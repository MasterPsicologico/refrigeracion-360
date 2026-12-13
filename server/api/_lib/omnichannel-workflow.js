/**
 * Shared rules for the customer journey, regardless of whether the request
 * entered through WhatsApp or the public web form.
 *
 * This module is deliberately side-effect free: persistence and delivery are
 * handled by the API/webhook layer, never by these transition rules.
 */
export const INTAKE_FIELDS = [
  'service_slug',
  'equipment',
  'description',
  'city',
  'address',
  'customer_name',
  'preferred_date',
  'preferred_time_window'
];

export const INTAKE_PROMPTS = {
  service_slug: '¿Qué servicio necesitas?',
  equipment: '¿Qué equipo necesitas que revisemos? Indica el tipo, marca o modelo si lo conoces.',
  description: 'Cuéntame qué problema presenta el equipo y desde cuándo ocurre.',
  city: '¿En qué ciudad o municipio se encuentra el servicio?',
  address: '¿Cuál es la dirección completa donde debemos atenderte?',
  customer_name: '¿A nombre de quién registramos la solicitud?',
  preferred_date: '¿Qué fecha prefieres para la visita? Puedes indicar día, mes y año.',
  preferred_time_window: '¿En qué franja horaria prefieres la visita? Por ejemplo, mañana o tarde.'
};

export function nextIntakeField(data = {}) {
  return INTAKE_FIELDS.find(field => {
    const value = data[field];
    return value === undefined || value === null || String(value).trim() === '';
  }) || null;
}

export function advanceIntake(data = {}, field, value) {
  if (!INTAKE_FIELDS.includes(field)) throw new Error('Campo de solicitud no reconocido.');
  if (typeof value !== 'string' || !value.trim()) throw new Error('La respuesta no puede estar vacía.');
  const next = { ...data, [field]: value.trim() };
  const nextField = nextIntakeField(next);
  return {
    data: next,
    next_field: nextField,
    complete: nextField === null,
    prompt: nextField ? INTAKE_PROMPTS[nextField] : null
  };
}

/**
 * A requested time is not a confirmed appointment. The technician and
 * customer must both explicitly accept the same proposal.
 */
export const SCHEDULE_STATES = Object.freeze({
  REQUESTED: 'requested',
  WAITING_TECHNICIAN: 'waiting_technician',
  WAITING_CUSTOMER: 'waiting_customer',
  CONFIRMED: 'confirmed',
  NEEDS_ADMIN: 'needs_admin',
  CANCELLED: 'cancelled'
});

export function proposeSchedule({ actor, date, time_window, current_state }) {
  if (!['technician', 'customer', 'admin'].includes(actor)) throw new Error('Actor de programación inválido.');
  if (!date || !time_window) throw new Error('La propuesta requiere fecha y franja horaria.');
  if (current_state === SCHEDULE_STATES.CONFIRMED || current_state === SCHEDULE_STATES.CANCELLED) {
    throw new Error('No se puede modificar una cita confirmada o cancelada sin reabrirla administrativamente.');
  }
  return {
    state: actor === 'technician' ? SCHEDULE_STATES.WAITING_CUSTOMER : SCHEDULE_STATES.WAITING_TECHNICIAN,
    proposed_by: actor,
    date,
    time_window,
    customer_accepted_at: actor === 'customer' ? new Date().toISOString() : null,
    technician_accepted_at: actor === 'technician' ? new Date().toISOString() : null,
    confirmed_at: null
  };
}

export function respondToSchedule(proposal, { actor, accepted }) {
  if (!proposal || ![SCHEDULE_STATES.WAITING_CUSTOMER, SCHEDULE_STATES.WAITING_TECHNICIAN].includes(proposal.state)) {
    throw new Error('No hay una propuesta pendiente de confirmación.');
  }
  if (typeof accepted !== 'boolean') throw new Error('La respuesta debe ser aceptar o rechazar.');
  const expectedActor = proposal.state === SCHEDULE_STATES.WAITING_CUSTOMER ? 'customer' : 'technician';
  if (actor !== expectedActor) throw new Error('La propuesta debe responderla la otra parte.');
  if (!accepted) {
    return {
      ...proposal,
      state: SCHEDULE_STATES.NEEDS_ADMIN,
      rejected_by: actor,
      customer_accepted_at: null,
      technician_accepted_at: null,
      confirmed_at: null
    };
  }
  const next = {
    ...proposal,
    [actor === 'customer' ? 'customer_accepted_at' : 'technician_accepted_at']: new Date().toISOString()
  };
  const bothAccepted = Boolean(next.customer_accepted_at && next.technician_accepted_at);
  return {
    ...next,
    state: bothAccepted ? SCHEDULE_STATES.CONFIRMED :
      (actor === 'customer' ? SCHEDULE_STATES.WAITING_TECHNICIAN : SCHEDULE_STATES.WAITING_CUSTOMER),
    confirmed_at: bothAccepted ? new Date().toISOString() : null
  };
}

export function maySendProactiveWhatsApp({ consent, templateApproved, withinServiceWindow }) {
  if (!consent) return false;
  return Boolean(withinServiceWindow || templateApproved);
}
