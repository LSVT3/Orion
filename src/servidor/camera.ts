// Câmera: será ligada ao ASCOM na etapa B.
export const cancelar = () => {};
export async function conectar(): Promise<string> { throw new Error("Câmera ainda não disponível neste servidor"); }
export async function fotografar(_segundos: number, _focal: unknown): Promise<Buffer> { throw new Error("Câmera ainda não disponível neste servidor"); }
