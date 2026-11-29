export function databasePoolSize(value: string | undefined) {
  if (value === undefined || value === "") return 2;
  const size = Number(value);
  if (!Number.isInteger(size) || size < 1 || size > 5) throw new Error("DATABASE_POOL_SIZE must be an integer between 1 and 5.");
  return size;
}
