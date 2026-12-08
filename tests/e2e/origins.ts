const offset = Number(process.env.BHUVAMART_E2E_PORT_OFFSET || 0);
export const demoPort = 4316 + offset;
export const productionPort = 4317 + offset;
export const livePort = 4318 + offset;
export const testOrigin = (port: number) => `http://127.0.0.1:${port}`;
