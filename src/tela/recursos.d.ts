/* imagens entram no tela.html como texto (data:), pelo esbuild */
declare module "*.jpg" { const dados: string; export default dados; }
