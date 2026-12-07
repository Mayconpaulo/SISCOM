# Fontes locais (public/fonts)

- `cmu-serif-roman.css` — **Computer Modern Serif Roman** (Computer Modern Unicode,
  projeto cm-unicode, CTAN). É a fonte do PDF "PRISMA RANCHO" do Maycon
  (`CMUSerif-Roman`, confirmada com `pdftotext`/`pdffonts`) e a fonte dos prismas
  de Rancho. A fonte é embutida em base64 (subconjunto woff2, 19,8 KB, 213 glifos:
  Latin-1 + pontuação, gerado com `fontTools` a partir do `cmunrm.otf`) porque o
  fluxo de push (snapshot) só aceita arquivos de texto — não há arquivo binário
  de fonte no repo. Licença: GUST Font License (livre para uso e redistribuição;
  ver o pacote cm-unicode no CTAN). A cópia completa do `cmunrm.otf` fica fora do
  repo, em `~/workspace/siscom-rancho/harness/fonts/cmunrm.otf` (só para o
  harness de verificação local).
