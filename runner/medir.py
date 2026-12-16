#!/usr/bin/env python3
"""Mede cada stack em cada cenário.

Nos cenários de capacidade: busca três vezes a maior taxa de cada stack dentro do
SLO e depois faz três rodadas na taxa comum de cada grupo de stacks. O S1 só faz as
rodadas, numa taxa fixa; o S8 passa da capacidade medida no S5; o S7 mede a partida,
sem carga. As stacks se alternam a cada repetição. O que já foi medido fica em
results/; rodar de novo continua de onde parou.

Depois vêm os experimentos: variações de uma stack, medidas com as mesmas regras
e comparadas só entre si.

Com --ensaio, só confere em cerca de um minuto por stack se a esteira funciona:
carga baixa, sem busca e sem gravar nada.
"""

import argparse
import json
import sys
import time
from datetime import datetime, timezone
from statistics import median

import ambiente
import codigo
from ambiente import RAIZ, Falha
from regras import (
    LONGE,
    SLO_ERROS,
    SLO_P99_MS,
    alternar,
    banco_saturado,
    buscar_capacidade,
    dentro_do_slo,
    estatisticas,
    extrair,
    gerador_saturado,
    linha_do_tempo,
    longe_do_slo,
    problemas_da_rodada,
    resumir,
    resumir_partidas,
    resumir_saturacao,
    taxa_comum,
    tempo_de_recuperacao,
)

# Como cada cenário é medido, na ordem da medição:
#   capacidade  busca a maior taxa no SLO e faz as rodadas na taxa comum
#   taxa_fixa   só as rodadas, na taxa dada
#   saturacao   rodadas acima da capacidade que a stack teve no cenário `base`
#   partida     sem carga: tempo até a primeira resposta, memória e imagem
CENARIOS = {
    # Sem busca: o k6 satura antes das APIs mais rápidas, e o resultado seria a
    # capacidade dele. A taxa fixa compara quanta CPU cada stack gasta por requisição.
    "S1": {"tipo": "taxa_fixa", "taxa": 10_000},
    "S2": {"tipo": "capacidade", "inicial": 2000},
    "S3": {"tipo": "capacidade", "inicial": 1000, "escrita": True},
    # Um bcrypt de custo 10 leva dezenas de milissegundos. Com o SLO de 100 ms, o
    # cenário mediria o custo do hash, e não quantos cabem em paralelo.
    "S4": {"tipo": "capacidade", "inicial": 20, "minima": 1, "p99_ms": 500},
    "S5": {"tipo": "capacidade", "inicial": 2000, "escrita": True},
    # Cada conversa dura ~1 s, então a capacidade é também o número de conversas
    # simultâneas. O p99 aceito é a conversa ideal, de 1 s, mais os 100 ms do SLO.
    "S6": {"tipo": "capacidade", "inicial": 200, "p99_ms": 1100, "llm": True},
    "S8": {"tipo": "saturacao", "base": "S5", "escrita": True},
    "S7": {"tipo": "partida"},
}
# Além de "todas", grupos de stacks comparados entre si numa taxa comum própria. Com
# todas juntas, a taxa sai da mais lenta e deixa as rápidas quase ociosas. Um grupo
# só vale se todas as stacks dele estiverem na medição.
GRUPOS = {"entrega-1": ["go", "rust", "node", "bun"]}
# Experimentos, medidos depois de tudo, nos cenários dados, com a taxa comum só das
# stacks de cada um. Resultados em results/<pasta>/experimentos/. Há dois tipos:
#   base e variacoes  a stack e versões dela em que só uma peça muda. A base é medida
#                     de novo ao lado delas; as variações ficam fora da comparação principal
#   atraso_do_banco_ms  as stacks da medição de novo, com esse atraso a mais em cada ida
#                     e volta até o banco, comparadas com o próprio resultado sem ele
EXPERIMENTOS = {
    # Isola o framework: o mesmo Node, o mesmo pg e o mesmo código fora das rotas.
    # S1 mede o custo do framework sem banco; S2 e S5, o peso dele numa API real.
    "frameworks-node": {"base": "node", "variacoes": ["node-express", "node-hono"], "cenarios": ["S1", "S2", "S5"]},
    # O mesmo código da Java, compilado para um binário nativo com o GraalVM: sem JVM e
    # sem JIT. O S7 mostra o ganho na partida e na memória; S1 e S5, o custo em CPU.
    "java-nativo": {"base": "java", "variacoes": ["java-nativo"], "cenarios": ["S1", "S5", "S7"]},
    # Em produção, o banco fica em outra máquina, a uma rede de distância. Com 1 ms a
    # mais em cada consulta, uma transação prende a conexão do pool por mais tempo.
    "banco-remoto": {"atraso_do_banco_ms": 1, "cenarios": ["S5"]},
}
VARIACOES = {v for e in EXPERIMENTOS.values() for v in e.get("variacoes", [])}
TENTATIVAS_POR_RODADA = 3

CONFIG = {
    "buscas": 3,
    # O primeiro degrau encontra a API recém-iniciada e aquece o JIT. Nos seguintes,
    # ela já está quente, e a rampa só abre as conexões do k6.
    "busca_aquecimento_inicial": 30,
    "busca_aquecimento": 10,
    "busca_duracao": 15,
    # As repetições partem da capacidade já achada, em passos de 10%.
    "busca_fator_das_repeticoes": 1.1,
    "rodadas": 3,
    "aquecimento": 60,
    "duracao": 60,
    # Nas rodadas, a linha do tempo desde a partida da API, em janelas deste tamanho.
    "linha_do_tempo_janela": 5,
    # S8: a sobrecarga, em múltiplos da capacidade, e a volta a uma carga folgada.
    "sobrecarga": 1.5,
    "recuperacao_fracao": 0.5,
    "recuperacao": 60,
    "recuperacao_janela": 5,
    # S7: partidas por stack e espera antes de medir a memória ociosa.
    "partidas": 3,
    "espera_ociosa": 10,
}
ENSAIO = {"taxa": 500, "aquecimento": 4, "duracao": 8}
ENSAIO_TAXA = {"S3": 300, "S4": 5, "S6": 50}
# No ensaio do S8, uma capacidade fictícia e fases curtas.
ENSAIO_SATURACAO = {"capacidade": 400, "aquecimento": 4, "duracao": 6, "recuperacao": 10}


def informar(texto):
    print(f"[{datetime.now():%H:%M:%S}] {texto}", flush=True)


def gravar(caminho, dados):
    """Só troca o nome no fim: uma interrupção nunca deixa um arquivo pela metade."""
    caminho.parent.mkdir(parents=True, exist_ok=True)
    parcial = caminho.with_suffix(".parcial")
    parcial.write_text(json.dumps(dados, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    parcial.replace(caminho)


def carregar(caminho):
    return json.loads(caminho.read_text(encoding="utf-8")) if caminho.exists() else None


class Medicao:
    def __init__(self, stack, cenario, pasta=None, atraso_do_banco_ms=None):
        self.stack = stack
        self.cenario = cenario
        self.pasta = pasta and pasta / stack / cenario
        self.atraso_do_banco_ms = atraso_do_banco_ms
        # O RTT até o banco medido com o atraso, a cada API nova.
        self.rede = None
        self.definicao = CENARIOS[cenario]
        self.p99_maximo = self.definicao.get("p99_ms", SLO_P99_MS)
        mapa = ambiente.mapa_de_nucleos()
        self.cpus_do_gerador = {"carga": len(mapa["CPUS_CARGA"]), "llm": len(mapa["CPUS_LLM"])}
        self.cpus_do_banco = len(mapa["CPUS_POSTGRES"])

    def resumo(self, buscas, por_grupo):
        """`por_grupo` leva cada grupo à taxa dele e às rodadas da stack nessa taxa.
        Fica vazio quando nem a menor taxa coube no SLO."""
        capacidades = [b["capacidade"] or 0 for b in buscas]
        resumo = {
            "stack": self.stack,
            "cenario": self.cenario,
            "tipo": self.definicao["tipo"],
            "capacidade": estatisticas(capacidades) if capacidades else None,
            "limitada_pelo_gerador": any(b["limitada_pelo_gerador"] for b in buscas),
            "limitada_pelo_banco": any(b["limitada_pelo_banco"] for b in buscas),
            "consistente": all(
                r["consistente"] is not False for _, rodadas in por_grupo.values() for r in rodadas
            ),
            "grupos": {
                grupo: {"taxa": taxa, **resumir(rodadas)} for grupo, (taxa, rodadas) in por_grupo.items() if rodadas
            },
        }
        # No experimento do banco remoto, o RTT medido confirma o atraso de cada rodada.
        rtts = [r["rede"]["rtt_ms"] for _, rodadas in por_grupo.values() for r in rodadas if r.get("rede")]
        if rtts:
            resumo["rede"] = {"atraso_ms": self.atraso_do_banco_ms, "rtt_ms": estatisticas(rtts)}
        gravar(self.pasta / "resumo.json", resumo)
        return resumo

    def resumo_especial(self, medidas):
        """S7 e S8, que não têm busca nem taxa comum."""
        partida = self.definicao["tipo"] == "partida"
        resumo = {
            "stack": self.stack,
            "cenario": self.cenario,
            "tipo": self.definicao["tipo"],
            "consistente": all(m.get("consistente") is not False for m in medidas),
            **(resumir_partidas(medidas) if partida else resumir_saturacao(medidas)),
        }
        gravar(self.pasta / "resumo.json", resumo)
        return resumo

    def ensaiar(self):
        """Uma carga baixa, que qualquer stack atende, passando por toda a esteira."""
        tipo = self.definicao["tipo"]
        problemas = []
        if tipo == "partida":
            medida = self.medir_partida()
            if min(medida.values()) <= 0:
                problemas.append("métricas incompletas")
        elif tipo == "saturacao":
            self.preparar()
            medida = self.medir_saturacao(**ENSAIO_SATURACAO)
            if not medida["api_sobreviveu"] or medida["sobrecarga"]["requisicoes"] == 0:
                problemas.append("a API não passou pela sobrecarga leve do ensaio")
            if len(medida["recuperacao"]) != ENSAIO_SATURACAO["recuperacao"] // CONFIG["recuperacao_janela"]:
                problemas.append("janelas da recuperação incompletas")
            problemas += medida["problemas"]
        else:
            self.preparar()
            medida = self.medir(
                **{**ENSAIO, "taxa": ENSAIO_TAXA.get(self.cenario, ENSAIO["taxa"])}, com_linha_do_tempo=True
            )
            recursos = medida["recursos"]
            if not medida["dentro_do_slo"]:
                problemas.append("fora do SLO com carga baixa")
            janelas = (ENSAIO["aquecimento"] + 1 + ENSAIO["duracao"]) // CONFIG["linha_do_tempo_janela"]
            if len(medida["linha_do_tempo"]) != janelas or not all(p["vazao"] for p in medida["linha_do_tempo"]):
                problemas.append("linha do tempo incompleta")
            if self.consistencia() is False:
                problemas.append("dados inconsistentes")
            # A CPU do LLM falso só conta no S6; parado, ele pode nem aparecer no cAdvisor.
            servicos = {"api", "postgres", "carga"} | ({"llm"} if self.definicao.get("llm") else set())
            faltam = servicos - recursos["cpu"].keys()
            faltam |= {nome for nome, valor in recursos.items() if valor is None}
            if faltam:
                problemas.append(f"métricas incompletas: {', '.join(sorted(faltam))}")
        if problemas:
            raise Falha("; ".join(problemas))
        rede = f", RTT até o banco {self.rede['rtt_ms']:.2f} ms" if self.rede else ""
        informar(f"{self.stack} {self.cenario}: ok{rede}")

    def consistencia(self):
        """None quando o cenário não escreve no banco."""
        return ambiente.banco_consistente() if self.definicao.get("escrita") else None

    def preparar(self):
        # Restaurar derruba as conexões, então a API sobe depois.
        ambiente.derrubar_api(self.stack)
        ambiente.banco("restaurar")
        self.subir_api()

    def subir_api(self):
        ambiente.subir_api(self.stack)
        if self.atraso_do_banco_ms:
            self.rede = ambiente.atrasar_banco(self.stack, self.atraso_do_banco_ms)

    def medir(self, taxa, aquecimento, duracao, com_linha_do_tempo=False):
        extras = {"linha_do_tempo": CONFIG["linha_do_tempo_janela"]} if com_linha_do_tempo else {}
        metricas, fim = ambiente.gerar_carga(self.cenario, taxa, aquecimento, duracao, **extras)
        medida = {"taxa": taxa, **extrair(metricas, duracao)}
        if com_linha_do_tempo:
            medida["linha_do_tempo"] = linha_do_tempo(metricas, CONFIG["linha_do_tempo_janela"])
        medida["recursos"] = ambiente.recursos(self.stack, fim, duracao)
        medida["dentro_do_slo"] = dentro_do_slo(medida, self.p99_maximo)
        if self.rede:
            medida["rede"] = self.rede
        return medida

    def medir_saturacao(self, capacidade, aquecimento, duracao, recuperacao):
        """Aquece na taxa folgada, passa da capacidade e volta, em janelas curtas."""
        janela = CONFIG["recuperacao_janela"]
        taxa = int(capacidade * CONFIG["sobrecarga"])
        base = max(int(capacidade * CONFIG["recuperacao_fracao"]), 1)
        metricas, fim = ambiente.gerar_carga(
            self.cenario, taxa, aquecimento, duracao, base=base, recuperacao=recuperacao, janela=janela
        )
        janelas = [extrair(metricas, janela, f"recuperacao_{i}") for i in range(recuperacao // janela)]
        for medida in janelas:
            medida["dentro_do_slo"] = dentro_do_slo(medida, self.p99_maximo)
        sobrecarga = extrair(metricas, duracao, "sobrecarga")
        recursos = ambiente.recursos(self.stack, fim - recuperacao, duracao)
        problemas = []
        if sobrecarga["requisicoes"] == 0:
            problemas.append("nenhuma requisição na sobrecarga")
        # A API pode ter caído na sobrecarga: isso é resultado. Só o gerador invalida.
        if "carga" not in recursos["cpu"]:
            problemas.append("sem medida de CPU do gerador")
        elif gerador_saturado({"recursos": recursos}, self.cpus_do_gerador):
            problemas.append("gerador de carga saturado na sobrecarga")
        return {
            "capacidade_base": capacidade,
            "taxa": taxa,
            "taxa_de_recuperacao": base,
            "sobrecarga": sobrecarga,
            "recuperacao": janelas,
            "tempo_de_recuperacao_s": tempo_de_recuperacao([j["dentro_do_slo"] for j in janelas], janela),
            "api_sobreviveu": ambiente.api_responde(),
            "recursos": recursos,
            "problemas": problemas,
        }

    def medir_partida(self):
        tempo = ambiente.partida(self.stack)
        time.sleep(CONFIG["espera_ociosa"])
        return {
            "tempo_ate_1a_resposta_ms": tempo,
            "memoria_ociosa_bytes": ambiente.memoria(self.stack),
            "imagem_bytes": ambiente.tamanho_da_imagem(self.stack),
        }

    def partida(self, numero):
        arquivo = self.pasta / f"partida-{numero}.json"
        salva = carregar(arquivo)
        if salva:
            return salva
        medida = self.medir_partida()
        gravar(arquivo, medida)
        informar(
            f"  {self.stack} partida {numero}: {medida['tempo_ate_1a_resposta_ms']:.0f} ms  "
            f"RAM ociosa {medida['memoria_ociosa_bytes'] / 2**20:.0f} MiB"
        )
        return medida

    def saturacao(self, numero, capacidade):
        arquivo = self.pasta / f"rodada-{numero}.json"
        salva = carregar(arquivo)
        if salva:
            return salva
        for tentativa in range(1, TENTATIVAS_POR_RODADA + 1):
            self.preparar()
            medida = self.medir_saturacao(
                capacidade, CONFIG["aquecimento"], CONFIG["duracao"], CONFIG["recuperacao"]
            )
            # Sem a API no ar, os dados ainda são conferidos: é o que ficou gravado.
            medida["consistente"] = self.consistencia()
            if not medida["problemas"]:
                gravar(arquivo, medida)
                recuperacao = medida["tempo_de_recuperacao_s"]
                informar(
                    f"  {self.stack} rodada {numero}: {medida['sobrecarga']['goodput']:.0f} req/s na sobrecarga, "
                    + (f"voltou ao SLO em {recuperacao} s" if recuperacao is not None else "não voltou ao SLO")
                    + ("" if medida["api_sobreviveu"] else ", API caiu")
                )
                return medida
            gravar(arquivo.with_name(f"rodada-{numero}.descartada-{tentativa}.json"), medida)
            informar(f"  {self.stack} rodada {numero} descartada: {'; '.join(medida['problemas'])}")
        raise Falha(f"rodada {numero} inválida em {TENTATIVAS_POR_RODADA} tentativas")

    def buscar(self, numero):
        arquivo = self.pasta / f"busca-{numero}.json"
        salva = carregar(arquivo)
        if salva:
            return salva

        # As repetições partem da capacidade já achada, em passos menores.
        anterior = carregar(self.pasta / f"busca-{numero - 1}.json") or {}
        inicial, fator = self.definicao["inicial"], 2
        if anterior.get("capacidade"):
            inicial, fator = anterior["capacidade"], CONFIG["busca_fator_das_repeticoes"]

        informar(f"{self.stack} {self.cenario}: busca {numero} da capacidade")
        self.preparar()
        degraus = []

        def avaliar(taxa):
            aquecimento = CONFIG["busca_aquecimento" if degraus else "busca_aquecimento_inicial"]
            medida = self.medir(taxa, aquecimento, CONFIG["busca_duracao"])
            medida["gerador_saturado"] = gerador_saturado(medida, self.cpus_do_gerador)
            medida["banco_saturado"] = banco_saturado(medida, self.cpus_do_banco)
            # Com o k6 saturado, nem a aprovação é confiável.
            passou = medida["dentro_do_slo"] and not medida["gerador_saturado"]
            degraus.append(medida)
            cpu = medida["recursos"]["cpu"]
            informar(
                f"  {taxa:>6} req/s  p99 {medida['latencia_ms'].get('p(99)', 0):7.2f} ms  "
                f"perdidas {medida['perdidas']:>6.0f}  "
                f"CPU api {cpu.get('api', 0):.2f} banco {cpu.get('postgres', 0):.2f} k6 {cpu.get('carga', 0):.2f}  "
                f"{'ok' if passou else 'k6 saturado' if medida['gerador_saturado'] else 'reprovada'}"
            )
            if not medida["dentro_do_slo"] and not ambiente.api_responde():
                self.subir_api()
            if passou:
                return True
            # Repetir só vale perto do limite: com o k6 saturado ou a API muito
            # acima do SLO, o resultado seria o mesmo.
            return LONGE if medida["gerador_saturado"] or longe_do_slo(medida, self.p99_maximo) else False

        capacidade = buscar_capacidade(avaliar, inicial, fator, minima=self.definicao.get("minima", 50))
        # Quem saturou na menor taxa acima da capacidade pode ser o teto, e não a API.
        acima = [d for d in degraus if d["taxa"] > (capacidade or 0)]
        menor = min((d["taxa"] for d in acima), default=None)
        limite = [d for d in acima if d["taxa"] == menor]
        busca = {
            "capacidade": capacidade,
            "limitada_pelo_gerador": any(d["gerador_saturado"] for d in limite),
            "limitada_pelo_banco": any(d["banco_saturado"] for d in limite),
            "degraus": degraus,
        }
        gravar(arquivo, busca)
        informar(f"  capacidade: {capacidade} req/s{avisos(busca)}")
        return busca

    def rodada(self, numero, taxa):
        arquivo = self.pasta / f"rodadas-{taxa}" / f"rodada-{numero}.json"
        salva = carregar(arquivo)
        if salva:
            return salva

        for tentativa in range(1, TENTATIVAS_POR_RODADA + 1):
            self.preparar()
            medida = self.medir(taxa, CONFIG["aquecimento"], CONFIG["duracao"], com_linha_do_tempo=True)
            medida["consistente"] = self.consistencia()
            medida["problemas"] = problemas_da_rodada(medida, self.cpus_do_gerador)
            if not medida["problemas"]:
                gravar(arquivo, medida)
                informar(
                    f"  {self.stack} rodada {numero}: {medida['goodput']:.0f} req/s  "
                    f"p99 {medida['latencia_ms']['p(99)']:.2f} ms  perdidas {medida['perdidas']:.0f}"
                    + ("  DADOS INCONSISTENTES" if medida["consistente"] is False else "")
                )
                return medida
            # A tentativa descartada também fica registrada.
            gravar(arquivo.with_name(f"rodada-{numero}.descartada-{tentativa}.json"), medida)
            informar(f"  {self.stack} rodada {numero} descartada: {'; '.join(medida['problemas'])}")
        raise Falha(f"rodada {numero} inválida em {TENTATIVAS_POR_RODADA} tentativas")


def avisos(dados):
    """O que pode ter limitado a capacidade no lugar da API."""
    texto = " (limite do gerador de carga)" if dados["limitada_pelo_gerador"] else ""
    return texto + (" (limite do banco)" if dados["limitada_pelo_banco"] else "")


def definir_taxas(pasta, cenario, stacks, capacidades, com_grupos=True):
    """Grupo -> (taxa comum, stacks), gravado para valer também ao retomar a medição.

    Só entram as stacks que couberam no SLO em alguma taxa. Sem `com_grupos`, só
    "todas": os experimentos não repetem as rodadas dos grupos.
    """
    if CENARIOS[cenario]["tipo"] == "taxa_fixa":
        return {"todas": (CENARIOS[cenario]["taxa"], stacks)}
    arquivo = pasta / f"taxa-{cenario}.json"
    salva = carregar(arquivo)
    if salva:
        novas = capacidades.keys() - salva["capacidades"].keys()
        if novas:
            raise Falha(
                f"a taxa comum do {cenario} foi calculada sem {', '.join(sorted(novas))}. "
                "Meça todas juntas, em outra PASTA="
            )
        return {grupo: (g["taxa"], g["stacks"]) for grupo, g in salva["grupos"].items()}

    aptas = [s for s in stacks if capacidades.get(s)]
    extras = GRUPOS if com_grupos else {}
    candidatos = {"todas": aptas, **{g: m for g, m in extras.items() if set(m) <= set(stacks)}}
    grupos = {}
    for grupo, membros in candidatos.items():
        membros = [s for s in stacks if s in membros and s in aptas]
        if membros:
            grupos[grupo] = (taxa_comum([capacidades[s] for s in membros]), membros)
    gravar(
        arquivo,
        {"capacidades": capacidades, "grupos": {g: {"taxa": t, "stacks": m} for g, (t, m) in grupos.items()}},
    )
    return grupos


def capacidades_da_base(pasta, cenario, stacks):
    """S8: a capacidade de cada stack no cenário de base, ou o motivo de não haver."""
    base = CENARIOS[cenario]["base"]
    salva = carregar(pasta / f"taxa-{base}.json")
    if not salva:
        raise Falha(f"o {cenario} usa a capacidade do {base}, que ainda não foi medido")
    capacidades, motivos = {}, {}
    for stack in stacks:
        resumo = carregar(pasta / stack / base / "resumo.json") or {}
        if not salva["capacidades"].get(stack):
            motivos[stack] = f"sem capacidade no {base}"
        elif resumo.get("limitada_pelo_gerador"):
            # Acima de uma capacidade que já era o teto do k6, ele saturaria.
            motivos[stack] = f"a capacidade no {base} foi o limite do gerador"
        else:
            capacidades[stack] = salva["capacidades"][stack]
    return capacidades, motivos


def medir_cenario(pasta, cenario, stacks, atraso_do_banco_ms=None, com_grupos=True):
    """Devolve os resumos e as falhas. Uma falha não interrompe as outras stacks."""
    tipo = CENARIOS[cenario]["tipo"]
    medicoes = {s: Medicao(s, cenario, pasta, atraso_do_banco_ms) for s in stacks}
    buscas = {s: [] for s in stacks}
    rodadas = {s: [] for s in stacks}
    falhas = {}

    def repetir(vezes, destino, passo, participantes):
        for numero in range(1, vezes + 1):
            for stack in alternar(participantes, numero - 1):
                if stack in falhas:
                    continue
                try:
                    destino[stack].append(passo(medicoes[stack], numero))
                except (Falha, OSError) as falha:
                    falhas[stack] = str(falha)
                    informar(f"FALHOU {stack} {cenario}: {falha}")
                finally:
                    ambiente.derrubar_api(stack)

    if tipo in ("partida", "saturacao"):
        if tipo == "partida":
            vezes, aptas, passo = CONFIG["partidas"], stacks, lambda medicao, n: medicao.partida(n)
        else:
            capacidades, motivos = capacidades_da_base(pasta, cenario, stacks)
            for stack, motivo in motivos.items():
                informar(f"{stack} {cenario}: não medido, {motivo}")
            vezes, aptas = CONFIG["rodadas"], [s for s in stacks if s in capacidades]
            passo = lambda medicao, n: medicao.saturacao(n, capacidades[medicao.stack])  # noqa: E731
        repetir(vezes, rodadas, passo, aptas)
        resumos = [medicoes[s].resumo_especial(rodadas[s]) for s in aptas if s not in falhas]
        return resumos, [f"{s} {cenario}" for s in falhas]

    if tipo == "capacidade":
        repetir(CONFIG["buscas"], buscas, lambda medicao, n: medicao.buscar(n), stacks)
        # Sem a capacidade de todas, a taxa comum sairia errada.
        if falhas:
            return [], [f"{s} {cenario}" for s in falhas]

    capacidades = {s: median(b["capacidade"] or 0 for b in buscas[s]) for s in stacks if buscas[s]}
    grupos = definir_taxas(pasta, cenario, stacks, capacidades, com_grupos)
    # Grupos com a mesma taxa compartilham as rodadas: cada stack mede cada taxa uma vez.
    for taxa in sorted({t for t, _ in grupos.values()}, reverse=True):
        participantes = [s for s in stacks if any(t == taxa and s in m for t, m in grupos.values())]
        nomes = ", ".join(g for g, (t, _) in grupos.items() if t == taxa)
        informar(f"{cenario}: rodadas a {taxa} req/s ({nomes})")
        repetir(
            CONFIG["rodadas"],
            rodadas,
            lambda medicao, n, taxa=taxa: (taxa, medicao.rodada(n, taxa)),
            participantes,
        )

    def por_grupo(stack):
        return {
            g: (t, [r for taxa, r in rodadas[stack] if taxa == t]) for g, (t, m) in grupos.items() if stack in m
        }

    resumos = [medicoes[s].resumo(buscas[s], por_grupo(s)) for s in stacks if s not in falhas]
    return resumos, [f"{s} {cenario}" for s in falhas]


def stacks_do_experimento(nome, stacks):
    """As da medição, quando o experimento muda o ambiente; senão, a base e as variações."""
    experimento = EXPERIMENTOS[nome]
    if "base" not in experimento:
        return list(stacks)
    return [experimento["base"], *experimento["variacoes"]]


def cenarios_do_experimento(nome, cenarios):
    """Na ordem da tabela, só os que também foram pedidos."""
    return [c for c in cenarios if c in EXPERIMENTOS[nome]["cenarios"]]


def medir_experimentos(pasta, nomes, cenarios, stacks):
    """Cada experimento numa pasta própria, com a taxa comum só das stacks dele."""
    resumos, falhas = [], []
    for nome in nomes:
        destino = pasta / "experimentos" / nome
        atraso = EXPERIMENTOS[nome].get("atraso_do_banco_ms")
        for cenario in cenarios_do_experimento(nome, cenarios):
            informar(f"experimento {nome}: {cenario}")
            try:
                novos, novas_falhas = medir_cenario(
                    destino, cenario, stacks_do_experimento(nome, stacks), atraso, com_grupos=False
                )
            except Falha as falha:
                novos, novas_falhas = [], [f"{nome} {cenario}"]
                informar(f"FALHOU experimento {nome} {cenario}: {falha}")
            resumos += [{**r, "experimento": nome} for r in novos]
            falhas += novas_falhas
    return resumos, falhas


def abrir_pasta(pasta):
    """Uma pasta só recebe medidas do mesmo código, máquina e configuração."""
    atual = {
        "codigo": ambiente.versao_do_codigo(),
        "maquina": ambiente.descrever_maquina(),
        "imagens": ambiente.imagens(),
        "configuracao": {
            **CONFIG,
            "cenarios": CENARIOS,
            "grupos": GRUPOS,
            "experimentos": EXPERIMENTOS,
            "slo": {"p99_ms": SLO_P99_MS, "taxa_de_erros": SLO_ERROS},
        },
    }
    arquivo = pasta / "metadata.json"
    anterior = carregar(arquivo)
    if anterior:
        mudou = [c for c in ("codigo", "maquina", "imagens", "configuracao") if anterior[c] != atual[c]]
        if mudou:
            raise Falha(f"results/{pasta.name} foi medida com outra versão de: {', '.join(mudou)}. Use PASTA=")
        return
    # O tamanho do código sai do commit, já conferido acima; vai para o site.
    inicio = datetime.now(timezone.utc).isoformat(timespec="seconds")
    gravar(arquivo, {"inicio": inicio, **atual, "tamanho_do_codigo": codigo.medir_todas()})


def marcar_fim(pasta):
    """Quando a medição parou pela última vez. Com várias noites, o site mostra o período."""
    arquivo = pasta / "metadata.json"
    gravar(arquivo, {**carregar(arquivo), "fim": datetime.now(timezone.utc).isoformat(timespec="seconds")})


def mostrar(resumos):
    capacidade = [r for r in resumos if r["tipo"] in ("capacidade", "taxa_fixa")]
    if capacidade:
        mostrar_capacidade(capacidade)
    saturacao = [r for r in resumos if r["tipo"] == "saturacao"]
    if saturacao:
        print(f"\n{'stack':<14}{'cenário':<9}{'goodput':>10}{'falhas':>9}{'p99 ms':>9}{'recuperação':>13}{'no ar':>7}")
        for r in saturacao:
            tempo = r["tempo_de_recuperacao_s"]
            recuperacao = f"{tempo['mediana']:.0f} s" if tempo else "não voltou"
            print(
                f"{r['stack']:<14}{r['cenario']:<9}{r['goodput_na_sobrecarga']['mediana']:>10.0f}"
                f"{r['falhas_na_sobrecarga']['mediana']:>9.1%}{r['p99_na_sobrecarga_ms']['mediana']:>9.0f}"
                f"{recuperacao:>13}"
                f"{r['sobreviveu']:>5}/{r['rodadas']}" + ("" if r["consistente"] else " DESCLASSIFICADA")
            )
    partidas = [r for r in resumos if r["tipo"] == "partida"]
    if partidas:
        print(f"\n{'stack':<14}{'1ª resposta':>13}{'RAM ociosa':>12}{'imagem':>10}")
        for r in partidas:
            print(
                f"{r['stack']:<14}{r['tempo_ate_1a_resposta_ms']['mediana']:>10.0f} ms"
                f"{r['memoria_ociosa_bytes']['mediana'] / 2**20:>8.0f} MiB{r['imagem_bytes'] / 2**20:>6.0f} MiB"
            )


def mostrar_capacidade(resumos):
    print(
        f"\n{'stack':<14}{'cenário':<9}{'capacidade':>11}{'variação':>10}"
        f"  {'grupo':<16}{'taxa comum':>11}{'p99 ms':>9}{'CPU µs/req':>12}{'no SLO':>8}"
    )
    for r in resumos:
        capacidade = r["capacidade"]
        inicio = f"{r['stack']:<14}{r['cenario']:<9}" + (
            f"{capacidade['mediana']:>11.0f}{capacidade['coeficiente_de_variacao']:>10.1%}"
            if capacidade
            else f"{'-':>11}{'-':>10}"
        )
        marca = avisos(r) + ("" if r["consistente"] else " DESCLASSIFICADA")
        if not r["grupos"]:
            print(inicio + marca)
        for grupo, g in r["grupos"].items():
            # Num experimento, "todas" são as stacks dele.
            nome = r.get("experimento", grupo) if grupo == "todas" else grupo
            print(
                f"{inicio}  {nome:<16}{g['taxa']:>11}{g['p99_ms']['mediana']:>9.2f}"
                f"{g['cpu_us_por_requisicao']['mediana']:>12.1f}{g['dentro_do_slo']:>6}/{g['rodadas']}{marca}"
            )
            inicio = " " * len(inicio)


def ler_opcoes():
    # As variações só entram pelos experimentos.
    stacks = [s for s in ambiente.stacks_disponiveis() if s not in VARIACOES]
    opcoes = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    opcoes.add_argument("--stacks", nargs="+", choices=stacks)
    opcoes.add_argument("--cenarios", nargs="+", choices=list(CENARIOS), default=list(CENARIOS))
    opcoes.add_argument(
        "--experimentos",
        nargs="*",
        choices=list(EXPERIMENTOS),
        help="padrão: todos, se --stacks não for usado; sem nomes, nenhum",
    )
    opcoes.add_argument("--ensaio", action="store_true", help="só confere se a esteira funciona")
    opcoes.add_argument("--pasta", help="nome da pasta em results/ (padrão: a data de hoje)")
    args = opcoes.parse_args()
    # Sempre na ordem da tabela: o S8 depende do S5.
    args.cenarios = [c for c in CENARIOS if c in args.cenarios]
    if args.experimentos is None:
        args.experimentos = [] if args.stacks else list(EXPERIMENTOS)
    args.experimentos = [e for e in args.experimentos if cenarios_do_experimento(e, args.cenarios)]
    args.stacks = args.stacks or stacks
    return args


def main():
    args = ler_opcoes()
    pasta = None
    if not args.ensaio:
        impedimentos = ambiente.problemas_do_ambiente()
        if ambiente.versao_do_codigo()["alteracoes_sem_commit"]:
            impedimentos.append("há alterações sem commit")
        if impedimentos:
            raise Falha("a medição oficial não pode começar:\n  - " + "\n  - ".join(impedimentos))
        pasta = RAIZ / "results" / (args.pasta or f"{datetime.now():%Y-%m-%d}")
        abrir_pasta(pasta)
        informar(f"resultados em results/{pasta.name}")

    variacoes = [v for e in args.experimentos for v in EXPERIMENTOS[e].get("variacoes", [])]
    for stack in [*args.stacks, *variacoes]:
        ambiente.conferir_isolamento(stack)
        ambiente.compose("build", f"api-{stack}", stack=stack)
    if any("atraso_do_banco_ms" in EXPERIMENTOS[e] for e in args.experimentos):
        ambiente.compose("build", "rede", stack="rede")
    ambiente.compose("up", "-d", "--build", "--wait", "postgres", "llm", *ambiente.OBSERVABILIDADE)

    inicio = time.monotonic()
    resumos, falhas = [], []
    if args.ensaio:
        # A base dos experimentos já passa pelo ensaio principal; as variações, só
        # pelos cenários do experimento. O atraso até o banco não depende da stack:
        # basta conferi-lo com a primeira.
        ensaios = [(s, args.cenarios, None) for s in args.stacks]
        for e in args.experimentos:
            cenarios = cenarios_do_experimento(e, args.cenarios)
            ensaios += [(v, cenarios, None) for v in EXPERIMENTOS[e].get("variacoes", [])]
            if "atraso_do_banco_ms" in EXPERIMENTOS[e]:
                ensaios.append((args.stacks[0], cenarios, EXPERIMENTOS[e]["atraso_do_banco_ms"]))
        for stack, cenarios, atraso in ensaios:
            for cenario in cenarios:
                try:
                    Medicao(stack, cenario, atraso_do_banco_ms=atraso).ensaiar()
                except (Falha, OSError) as falha:
                    falhas.append(f"{stack} {cenario}")
                    informar(f"FALHOU {stack} {cenario}: {falha}")
            ambiente.derrubar_api(stack)
    else:
        for cenario in args.cenarios:
            try:
                novos, novas_falhas = medir_cenario(pasta, cenario, args.stacks)
            except Falha as falha:
                novos, novas_falhas = [], [cenario]
                informar(f"FALHOU {cenario}: {falha}")
            resumos += novos
            falhas += novas_falhas
        novos, novas_falhas = medir_experimentos(pasta, args.experimentos, args.cenarios, args.stacks)
        resumos += novos
        falhas += novas_falhas
        marcar_fim(pasta)

    if resumos:
        mostrar(resumos)
    informar(f"terminou em {(time.monotonic() - inicio) / 60:.0f} min, {len(falhas)} falha(s)")
    return 1 if falhas else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Falha as falha:
        sys.exit(f"Erro: {falha}")
    except KeyboardInterrupt:
        sys.exit("\nInterrompido. Rode o mesmo comando para continuar.")
