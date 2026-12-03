export const TEMPORAL_ADDRESS = process.env.TEMPORAL_ADDRESS ?? 'localhost:7233';
export const TEMPORAL_NAMESPACE = process.env.TEMPORAL_NAMESPACE ?? 'default';
export const TASK_QUEUE = process.env.TASK_QUEUE ?? 'hotel-search';
export const PORT = Number(process.env.PORT ?? 4000);
export const SUPPLIER_BASE_URL = process.env.SUPPLIER_BASE_URL ?? `http://localhost:${PORT}`;
