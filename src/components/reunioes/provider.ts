const reasons: Record<string, string> = {
  missing_key: 'Chave da OpenAI ausente.',
  invalid_key: 'A OpenAI recusou a chave.',
  quota: 'A cota da OpenAI está esgotada.',
  rate_limit: 'Limite temporário de requisições da OpenAI.',
  connection: 'Falha de conexão com a OpenAI.',
  timeout: 'A OpenAI demorou a responder.',
  model: 'Modelo indisponível na OpenAI.',
  access: 'A OpenAI recusou o acesso.',
  service: 'Serviço da OpenAI indisponível.',
  configuration: 'Verifique a configuração da OpenAI.',
};
export function fallbackText(code?: string) {
  return code && Object.prototype.hasOwnProperty.call(reasons, code) ? reasons[code] : 'OpenAI indisponível.';
}
