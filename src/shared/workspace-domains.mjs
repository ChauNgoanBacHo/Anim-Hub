const COMPANY_DOMAINS = ['enotion.io', 'tekgon.com'];
export function workspaceDomains(configuration = '') {
  const domains = [...new Set(String(configuration).toLowerCase().split(/[,;\s]+/).map(value => value.trim().replace(/^@/, '')).filter(Boolean))];
  // Existing releases/build configuration may still specify only the old domain.
  if (domains.some(domain => COMPANY_DOMAINS.includes(domain))) {
    for (const domain of COMPANY_DOMAINS) if (!domains.includes(domain)) domains.push(domain);
  }
  return domains;
}
export function emailDomain(email = '') {
  return String(email).trim().toLowerCase().split('@')[1] || '';
}
export function workspaceUserAllowed(user, domains) {
  if (!domains.length) return true;
  return user?.email_verified === true && domains.includes(emailDomain(user.email)) && domains.includes(String(user.hd || '').toLowerCase());
}
export function ownershipDomainsAllowed(sender, recipient) {
  const from = emailDomain(sender), to = emailDomain(recipient);
  return Boolean(from && to && (from === to || COMPANY_DOMAINS.includes(from) && COMPANY_DOMAINS.includes(to)));
}
