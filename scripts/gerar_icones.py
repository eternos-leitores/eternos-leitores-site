"""Gera os ícones do app (PWA) em public/img/app/ a partir do brasão original fora de public/.

Uso:
  python scripts/gerar_icones.py
"""
from pathlib import Path
from PIL import Image

RAIZ = Path(__file__).resolve().parent.parent
ORIGEM = RAIZ.parent / "Assest" / "Logo_Eternos_Leitores.jpeg"
SAIDA = RAIZ / "public" / "img" / "app"
FUNDO_BORDO = (0x4A, 0x00, 0x07)  # #4A0007


def centralizar_em_tela(img: Image.Image, tamanho: int, fracao: float, fundo_rgba=None) -> Image.Image:
    if fundo_rgba is None:
        tela = Image.new("RGBA", (tamanho, tamanho), (0, 0, 0, 0))
    else:
        tela = Image.new("RGBA", (tamanho, tamanho), fundo_rgba)

    alvo = int(round(tamanho * fracao))
    copia = img.copy()
    copia.thumbnail((alvo, alvo), Image.Resampling.LANCZOS)
    x = (tamanho - copia.width) // 2
    y = (tamanho - copia.height) // 2
    tela.paste(copia, (x, y), copia if copia.mode == "RGBA" else None)
    return tela


def main() -> None:
    if not ORIGEM.exists():
        raise FileNotFoundError(f"Logo original não encontrado em: {ORIGEM}")

    SAIDA.mkdir(parents=True, exist_ok=True)
    base = Image.open(ORIGEM).convert("RGBA")

    # Ícones padrão (192 e 512): brasão inteiro preenchido com fundo bordô
    fundo = FUNDO_BORDO + (255,)
    centralizar_em_tela(base, 192, 1.0, fundo).convert("RGB").save(SAIDA / "icone-192.png", "PNG", optimize=True)
    centralizar_em_tela(base, 512, 1.0, fundo).convert("RGB").save(SAIDA / "icone-512.png", "PNG", optimize=True)

    # Ícone maskable (512): brasão ocupando 78% do centro sobre fundo bordô #4A0007
    centralizar_em_tela(base, 512, 0.78, fundo).convert("RGB").save(SAIDA / "icone-maskable-512.png", "PNG", optimize=True)

    # Apple touch icon (180x180): fundo bordô sólido, sem transparência
    centralizar_em_tela(base, 180, 0.92, fundo).convert("RGB").save(SAIDA / "apple-touch-icon.png", "PNG", optimize=True)

    for arq in sorted(SAIDA.glob("*.png")):
        print(f"Gerado: {arq.relative_to(RAIZ)} ({arq.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
