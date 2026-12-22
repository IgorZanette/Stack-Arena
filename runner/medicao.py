"""A medição de uma stack num cenário: ensaio, busca, rodada, saturação e partida."""

import json
import time
from datetime import datetime

import ambiente
from ambiente import Falha
from bancada import CENARIOS, CONFIG, SLO_P99_MS
from regras import (
    LONGE,
    banco_saturado,
    buscar_capacidade,
    dentro_do_slo,
    estatisticas,
    extrair,
    gerador_saturado,
    linha_do_tempo,
    longe_do_slo,
    problemas_da_rodada,
    resumir_cenario,
    resumir_partidas,
    resumir_saturacao,
    tempo_de_recuperacao,
)

TENTATIVAS_POR_RODADA = 3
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


def avisos(dados):
    """O que pode ter limitado a capacidade no lugar da API."""
    texto = " (limite do gerador de carga)" if dados["limitada_pelo_gerador"] else ""
    return texto + (" (limite do banco)" if dados["limitada_pelo_banco"] else "")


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
        resumo = resumir_cenario(self.stack, self.cenario, self.definicao["tipo"], buscas, por_grupo)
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
