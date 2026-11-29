/** Підхоплює .env.local, якщо він є. Значення ключів ніде не друкуються. */
export function loadLocalEnv(path = '.env.local'): void {
  try {
    process.loadEnvFile(path);
  } catch {
    // файлу немає — працюємо з тим, що є в оточенні
  }
}
