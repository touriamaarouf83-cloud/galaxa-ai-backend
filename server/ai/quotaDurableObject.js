function utcDay() { return new Date().toISOString().slice(0, 10); }
function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}
function freshState(day) {
  return { day, requests: 0, tokens: 0, reservations: {}, cooldownUntil: 0, disabledKeys: {}, cursor: -1 };
}

export class AIQuota {
  constructor(state) { this.state = state; }

  async fetch(request) {
    if (request.method !== "POST")
      return Response.json({ error: "method_not_allowed" }, { status: 405 });
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body))
      return Response.json({ error: "invalid_json" }, { status: 400 });
    const operation = new URL(request.url).pathname.slice(1);
    if (!["reserve", "usage", "release", "cooldown", "quarantine", "status", "claim", "complete", "abandon"].includes(operation))
      return Response.json({ error: "not_found" }, { status: 404 });
    return this.state.blockConcurrencyWhile(() => this[operation](body));
  }

  async claim(body) {
    if (typeof body.owner !== "string" || !body.owner) return Response.json({ error: "invalid_owner" }, { status: 400 });
    const current = await this.state.storage.get("request");
    if (current && current.expiresAt > Date.now()) return Response.json({ error: "duplicate_request" }, { status: 409 });
    const expiresAt = Date.now() + 900000;
    await this.state.storage.put("request", { owner: body.owner, expiresAt, completed: false });
    await this.state.storage.setAlarm(expiresAt);
    return Response.json({ ok: true });
  }

  async complete(body) {
    const current = await this.state.storage.get("request");
    if (!current || current.owner !== body.owner || current.expiresAt <= Date.now())
      return Response.json({ error: "request_lease_lost" }, { status: 409 });
    const expiresAt = Date.now() + 86400000;
    await this.state.storage.put("request", { ...current, completed: true, expiresAt });
    await this.state.storage.setAlarm(expiresAt);
    return Response.json({ ok: true });
  }

  async abandon(body) {
    const current = await this.state.storage.get("request");
    if (current?.owner === body.owner && !current.completed) {
      await this.state.storage.delete("request");
      await this.state.storage.deleteAlarm();
    }
    return Response.json({ ok: true });
  }

  async alarm() {
    const current = await this.state.storage.get("request");
    if (current && current.expiresAt <= Date.now()) await this.state.storage.delete("request");
    else if (current) await this.state.storage.setAlarm(current.expiresAt);
  }

  async load() {
    const today = utcDay();
    let data = await this.state.storage.get("quota");
    if (!data) data = freshState(today);
    else if (data.day !== today) {
      data = {
        ...freshState(today),
        cooldownUntil: number(data.cooldownUntil),
        disabledKeys: data.disabledKeys || {}
      };
    }
    for (const [id, reservation] of Object.entries(data.reservations || {})) {
      if (typeof reservation === "object" && number(reservation.expiresAt) <= Date.now()) delete data.reservations[id];
    }
    return data;
  }

  async reserve(body) {
    const data = await this.load();
    const now = Date.now();
    if (data.cooldownUntil > now)
      return Response.json({ error: "provider_cooldown", retryAt: data.cooldownUntil }, { status: 429 });
    const requestLimit = number(body.dailyRequestLimit);
    const tokenLimit = number(body.dailyTokenLimit);
    const reservedTokens = number(body.reservedTokens);
    if ((requestLimit && data.requests >= requestLimit) ||
        (tokenLimit && data.tokens + Object.values(data.reservations).reduce((sum, value) => sum + number(typeof value === "object" ? value.tokens : value), 0) + reservedTokens > tokenLimit))
      return Response.json({ error: "quota_exhausted" }, { status: 429 });

    const keys = (Array.isArray(body.keys) ? body.keys : []).slice().sort((a, b) => a.index - b.index);
    const cursor = Number.isInteger(data.cursor) ? data.cursor : -1;
    const ordered = [...keys.filter(k => k.index > cursor), ...keys.filter(k => k.index <= cursor)];
    for (const key of ordered) {
      const index = Number(key?.index);
      if (!Number.isInteger(index) || index < 0) continue;
      if (number(data.disabledKeys[String(index)]) > now) continue;
      data.requests += 1;
      data.cursor = index;
      if (body.reservationId) data.reservations[String(body.reservationId)] = { tokens: reservedTokens, expiresAt: now + 120000 };
      await this.state.storage.put("quota", data);
      return Response.json({ keyIndex: index });
    }
    await this.state.storage.put("quota", data);
    return Response.json({ error: "credentials_unavailable" }, { status: 503 });
  }

  async usage(body) {
    const data = await this.load();
    const reservationId = String(body.reservationId || "");
    if (!reservationId || !Object.hasOwn(data.reservations, reservationId)) return Response.json({ ok: true });
    delete data.reservations[reservationId];
    data.tokens += number(body.inputTokens) + number(body.outputTokens);
    await this.state.storage.put("quota", data);
    return Response.json({ ok: true });
  }

  async release(body) {
    const data = await this.load();
    if (body.reservationId) delete data.reservations[String(body.reservationId)];
    await this.state.storage.put("quota", data);
    return Response.json({ ok: true });
  }

  async cooldown(body) {
    const data = await this.load();
    data.cooldownUntil = Math.max(data.cooldownUntil, number(body.retryAt));
    await this.state.storage.put("quota", data);
    return Response.json({ ok: true });
  }

  async quarantine(body) {
    const index = Number(body.keyIndex);
    if (!Number.isInteger(index) || index < 0)
      return Response.json({ error: "invalid_key_index" }, { status: 400 });
    const data = await this.load();
    data.disabledKeys[String(index)] = Date.now() + Math.min(Math.max(number(body.durationMs), 1000), 86400000);
    await this.state.storage.put("quota", data);
    return Response.json({ ok: true });
  }

  async status() {
    const data = await this.load();
    const now = Date.now();
    return Response.json({
      day: data.day,
      requests: data.requests,
      tokens: data.tokens,
      cooldownUntil: data.cooldownUntil > now ? data.cooldownUntil : 0,
      quarantinedKeyCount: Object.values(data.disabledKeys).filter((until) => until > now).length
    });
  }
}
