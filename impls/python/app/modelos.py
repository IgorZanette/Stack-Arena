"""Formatos do JSON de entrada e validação."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field


def texto_ate(maximo: int) -> object:
    # O tamanho conta caracteres Unicode. O Postgres não armazena o caractere nulo.
    return Field(min_length=1, max_length=maximo, pattern=r"^[^\x00]*$")


class Entrada(BaseModel):
    # strict recusa "1", true e 1.5 onde se espera um inteiro.
    # Campos desconhecidos são ignorados, como o contrato pede.
    model_config = ConfigDict(strict=True, extra="ignore")


class NovaTransacao(Entrada):
    tipo: Literal["credito", "debito"]
    valor: Annotated[int, Field(ge=1, le=100_000_000)]
    descricao: Annotated[str, texto_ate(100)]


class Login(Entrada):
    email: Annotated[str, texto_ate(100)]
    senha: Annotated[str, texto_ate(72)]
