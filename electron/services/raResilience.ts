export type ApiErrorCategory = 'rate_limit' | 'auth' | 'transient' | 'unknown';

export function classifyApiError(err: unknown): {
  category: ApiErrorCategory;
  message: string;
} {
  const raw =
    err instanceof Error ? err.message : 'Falha na comunicação com o RetroAchievements.';
  const redacted = raw.replace(/([?&]y=)[^&\s]+/gi, '$1[REDACTED]');

  if (/429|too many requests|rate\s*limit/i.test(redacted)) {
    return {
      category: 'rate_limit',
      message: 'Limite de requisições da API do RetroAchievements atingido.',
    };
  }
  if (/401|403|unauthorized|invalid api key/i.test(redacted)) {
    return {
      category: 'auth',
      message:
        'Usuário ou Web API Key recusados pelo RetroAchievements. Confira seus dados em Settings no site.',
    };
  }
  if (/500|502|503|504|fetch|network|timeout|enotfound|econnreset|econnrefused/i.test(redacted)) {
    return {
      category: 'transient',
      message: 'Sem conexão com o servidor do RetroAchievements no momento.',
    };
  }
  return {
    category: 'unknown',
    message: 'Não foi possível consultar a API do RetroAchievements. Verifique usuário e Web API Key.',
  };
}

export function computeBackoffDelayMs(
  consecutiveFailures: number,
  category: ApiErrorCategory
): number {
  const attempt = Math.max(1, consecutiveFailures);
  if (category === 'rate_limit') {
    return Math.min(300_000, 30_000 * 2 ** (attempt - 1));
  }
  if (category === 'auth') {
    return Math.min(300_000, 60_000 * 2 ** (attempt - 1));
  }
  return Math.min(180_000, 15_000 * 2 ** (attempt - 1));
}
