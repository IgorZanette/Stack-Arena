class ErroDaApi(Exception):
    """Erro previsto no contrato, que vira {"erro": codigo}."""

    def __init__(self, status: int, codigo: str) -> None:
        super().__init__(codigo)
        self.status = status
        self.codigo = codigo
