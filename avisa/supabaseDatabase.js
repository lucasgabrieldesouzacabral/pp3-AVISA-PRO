import Constants from 'expo-constants';
import { createClient } from '@supabase/supabase-js';
import { sendEventPushNotifications as sendExpoEventPushNotifications } from './services/pushNotifications';

function getExpoVariable(name) {
  const readProcess = typeof process !== 'undefined' ? process.env?.[name] : undefined;
  const readExtra = Constants?.expoConfig?.extra?.[name];
  return readProcess || readExtra || undefined;
}

const SUPABASE_URL = getExpoVariable('EXPO_PUBLIC_SUPABASE_URL') || getExpoVariable('NEXT_PUBLIC_SUPABASE_URL');
const SUPABASE_ANON_KEY =
  getExpoVariable('EXPO_PUBLIC_SUPABASE_ANON_KEY') ||
  getExpoVariable('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY') ||
  getExpoVariable('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY') ||
  getExpoVariable('NEXT_PUBLIC_SUPABASE_ANON_KEY');

function getSupabaseClient() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Configure EXPO_PUBLIC_SUPABASE_URL e EXPO_PUBLIC_SUPABASE_ANON_KEY para usar o banco compartilhado.');
  }

  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

export function initDatabase() {
  return true;
}

function normalizeText(value) {
  return String(value ?? '').trim();
}

function normalizeEventPayload(payload = {}) {
  const support = normalizeText(payload.support);
  const spots = Number(payload.spots);
  const collaboratorSpots = Number(payload.collaboratorSpots);
  const normalized = {
    titulo: normalizeText(payload.title),
    descricao: normalizeText(payload.description),
    data_evento: normalizeText(payload.date),
    horario: normalizeText(payload.time),
    local: normalizeText(payload.location),
    suporte_terceiros: support === 'yes' ? 1 : support === 'no' ? 0 : null,
    suporte_detalhes: normalizeText(payload.supportDetails),
    vagas_disponiveis: spots,
    colaboradores_disponiveis: support === 'yes' ? collaboratorSpots : 0,
    interesses: [...new Set((Array.isArray(payload.eventInterests) ? payload.eventInterests : [])
      .map(normalizeText)
      .filter(Boolean))],
    id_organizador_principal: Number(payload.organizerId),
    notifyUserIds: [...new Set((Array.isArray(payload.notifyUserIds) ? payload.notifyUserIds : []).map(Number))],
  };

  if (normalized.interesses.length > 8) {
    throw new Error('Selecione no máximo 8 interesses para o evento.');
  }

  if (!normalized.titulo || !normalized.descricao || !normalized.local) {
    throw new Error('Preencha o título, a descrição e o local do evento.');
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized.data_evento)) {
    throw new Error('Informe uma data válida para o evento.');
  }

  const [year, month, day] = normalized.data_evento.split('-').map(Number);
  const validDate = Number.isInteger(year)
    && Number.isInteger(month)
    && Number.isInteger(day)
    && month >= 1
    && month <= 12
    && day >= 1
    && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();

  if (!validDate) throw new Error('Informe uma data válida para o evento.');

  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(normalized.horario)) {
    throw new Error('Informe um horário válido para o evento.');
  }

  if (!Number.isSafeInteger(normalized.vagas_disponiveis) || normalized.vagas_disponiveis < 1) {
    throw new Error('As vagas disponíveis devem ser um número inteiro maior que zero.');
  }

  if (normalized.suporte_terceiros === null) {
    throw new Error('Informe se o evento precisa de suporte de terceiros.');
  }

  if (normalized.suporte_terceiros && !normalized.suporte_detalhes) {
    throw new Error('Descreva o tipo de colaboração necessária.');
  }
  if (!Number.isSafeInteger(normalized.colaboradores_disponiveis) || normalized.colaboradores_disponiveis < 0) {
    throw new Error('A quantidade de colaboradores deve ser um número inteiro igual ou maior que zero.');
  }
  if (normalized.suporte_terceiros && normalized.colaboradores_disponiveis < 1) {
    throw new Error('Informe pelo menos um colaborador quando o evento precisar de suporte.');
  }

  if (!Number.isSafeInteger(normalized.id_organizador_principal) || normalized.id_organizador_principal < 1) {
    throw new Error('Entre na sua conta para publicar um evento.');
  }

  if (normalized.notifyUserIds.some((id) => !Number.isSafeInteger(id) || id < 1)) {
    throw new Error('Selecione destinatários válidos para a notificação.');
  }

  if (!normalized.suporte_terceiros) normalized.suporte_detalhes = '';
  return normalized;
}

function normalizeUserRecord(row) {
  if (!row) return null;

  return {
    ...row,
    id_usuario: Number(row.id_usuario),
    matricula: row.matricula || null,
    interesses: row.interesses ?? [],
  };
}

async function fetchUsersByIds(ids) {
  const uniqueIds = [...new Set(ids.filter(Boolean).map(Number))];
  if (!uniqueIds.length) return {};

  const client = getSupabaseClient();
  const { data, error } = await client
    .from('usuarios')
    .select('id_usuario, nome_completo, email_institucional, matricula, tipo_usuario')
    .in('id_usuario', uniqueIds);

  if (error) throw error;

  return Object.fromEntries((data || []).map((user) => [Number(user.id_usuario), user]));
}

async function createNotification(id_usuario, mensagem) {
  const client = getSupabaseClient();
  const createdAt = new Date().toISOString();

  const { data, error } = await client
    .from('notificacoes')
    .insert({
      id_usuario: Number(id_usuario),
      mensagem,
      data_envio: createdAt,
      lida: 0,
    })
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

async function notifyAuthorities(mensagem) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('usuarios')
    .select('id_usuario')
    .in('tipo_usuario', ['Docente', 'Servidor']);

  if (error) throw error;
  await Promise.all((data || []).map((user) => createNotification(user.id_usuario, mensagem)));
}

export function normalizeRegistrationPayload(payload = {}) {
  return {
    nome_completo: normalizeText(payload.nome_completo),
    email_institucional: normalizeText(payload.email_institucional).toLowerCase(),
    matricula: normalizeText(payload.matricula),
    senha: normalizeText(payload.senha),
    tipo_usuario: normalizeText(payload.tipo_usuario),
    curso: normalizeText(payload.curso),
    CNDB: normalizeText(payload.CNDB),
    cpf: normalizeText(payload.cpf),
    expo_push_token: normalizeText(payload.expo_push_token),
  };
}

export function validateRegistrationPayload(payload = {}) {
  const normalized = normalizeRegistrationPayload(payload);

  if (!normalized.nome_completo) throw new Error('Informe o nome completo.');
  if (!normalized.email_institucional || !normalized.email_institucional.includes('@')) {
    throw new Error('Informe um e-mail institucional válido.');
  }
  if (!normalized.senha) throw new Error('Informe a senha.');
  if (!['Discente', 'Docente', 'Servidor'].includes(normalized.tipo_usuario)) {
    throw new Error('Selecione um tipo de usuário válido.');
  }

  if (normalized.tipo_usuario === 'Discente' && !normalized.curso) {
    throw new Error('Informe o curso do discente.');
  }

  if (normalized.tipo_usuario === 'Docente' && !normalized.CNDB) {
    throw new Error('Informe o CNDB do docente.');
  }

  if (normalized.tipo_usuario === 'Servidor' && !normalized.cpf) {
    throw new Error('Informe o CPF do servidor.');
  }

  return normalized;
}

export async function registerUser(payload = {}) {
  const normalized = validateRegistrationPayload(payload);
  const client = getSupabaseClient();

  const { data: existingUser } = await client
    .from('usuarios')
    .select('id_usuario')
    .eq('email_institucional', normalized.email_institucional)
    .maybeSingle();

  if (existingUser) throw new Error('E-mail institucional já cadastrado.');

  if (normalized.matricula) {
    const { data: existingMatricula } = await client
      .from('usuarios')
      .select('id_usuario')
      .eq('matricula', normalized.matricula)
      .maybeSingle();

    if (existingMatricula) throw new Error('Matrícula já cadastrada.');
  }

  const { data: userData, error: userError } = await client
    .from('usuarios')
    .insert({
      nome_completo: normalized.nome_completo,
      email_institucional: normalized.email_institucional,
      matricula: normalized.matricula || null,
      senha: normalized.senha,
      tipo_usuario: normalized.tipo_usuario,
      expo_push_token: normalized.expo_push_token || null,
    })
    .select('*')
    .single();

  if (userError) throw userError;

  const userId = Number(userData.id_usuario);

  if (normalized.tipo_usuario === 'Discente') {
    const { error: detailError } = await client.from('discentes').insert({ id_usuario: userId, curso: normalized.curso });
    if (detailError) throw detailError;
  }

  if (normalized.tipo_usuario === 'Docente') {
    const { error: detailError } = await client.from('docentes').insert({ id_usuario: userId, CNDB: Number(normalized.CNDB) });
    if (detailError) throw detailError;
  }

  if (normalized.tipo_usuario === 'Servidor') {
    const { error: detailError } = await client.from('servidores').insert({ id_usuario: userId, cpf: normalized.cpf });
    if (detailError) throw detailError;
  }

  return normalizeUserRecord({ ...userData, interesses: [] });
}

export async function registerDiscente(payload) {
  return registerUser({ ...payload, tipo_usuario: 'Discente' });
}

export async function registerDocente(payload) {
  return registerUser({ ...payload, tipo_usuario: 'Docente' });
}

export async function registerServidor(payload) {
  return registerUser({ ...payload, tipo_usuario: 'Servidor' });
}

export async function loginDiscente(email_institucional, senha) {
  return loginUser(email_institucional, senha);
}

export async function loginUser(email_institucional, senha) {
  const client = getSupabaseClient();
  const normalizedEmail = normalizeText(email_institucional).toLowerCase();
  const normalizedPassword = normalizeText(senha);

  if (!normalizedEmail || !normalizedPassword) {
    throw new Error('Informe e-mail e senha para entrar.');
  }

  const { data, error } = await client
    .from('usuarios')
    .select('*')
    .eq('email_institucional', normalizedEmail)
    .eq('senha', normalizedPassword)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error('E-mail ou senha inválidos.');

  return normalizeUserRecord({ ...data, interesses: await getUserInterests(data.id_usuario) });
}

export async function getUsers(excludeUserId) {
  const client = getSupabaseClient();
  let query = client
    .from('usuarios')
    .select('id_usuario, nome_completo, tipo_usuario')
    .order('nome_completo', { ascending: true });

  if (excludeUserId) query = query.neq('id_usuario', Number(excludeUserId));
  const { data, error } = await query;

  if (error) throw error;
  return data || [];
}

export async function updatePushToken(id_usuario, token) {
  const userId = Number(id_usuario);
  const pushToken = normalizeText(token);
  if (!Number.isSafeInteger(userId) || userId < 1 || !pushToken) {
    throw new Error('Não foi possível atualizar o token de notificações deste usuário.');
  }

  const client = getSupabaseClient();
  const { error } = await client
    .from('usuarios')
    .update({ expo_push_token: pushToken })
    .eq('id_usuario', userId);

  if (error) throw error;
}

export async function sendEventPushNotifications(userIds, event) {
  const recipientIds = [...new Set((Array.isArray(userIds) ? userIds : []).map(Number))]
    .filter((id) => Number.isSafeInteger(id) && id > 0);
  if (!recipientIds.length) return 0;

  const client = getSupabaseClient();
  const { data, error } = await client
    .from('usuarios')
    .select('expo_push_token')
    .in('id_usuario', recipientIds);

  if (error) throw error;

  return sendExpoEventPushNotifications((data || []).map((user) => user.expo_push_token), event);
}

export async function getUserInterests(id_usuario) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('usuario_interesses')
    .select('interesse')
    .eq('id_usuario', Number(id_usuario))
    .order('interesse', { ascending: true });

  if (error) throw error;
  return (data || []).map((row) => row.interesse);
}

export async function updateUserInterests(id_usuario, interests = []) {
  const client = getSupabaseClient();
  const normalized = [...new Set((interests || []).map((interest) => String(interest).trim()).filter(Boolean))].slice(0, 8);

  const { error: deleteError } = await client.from('usuario_interesses').delete().eq('id_usuario', Number(id_usuario));
  if (deleteError) throw deleteError;

  if (!normalized.length) return normalized;

  const { error } = await client
    .from('usuario_interesses')
    .insert(normalized.map((interesse) => ({ id_usuario: Number(id_usuario), interesse: interesse })));

  if (error) throw error;
  return normalized;
}

export async function getDiscenteById(id_usuario) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('usuarios')
    .select('id_usuario, nome_completo, email_institucional, matricula, tipo_usuario')
    .eq('id_usuario', Number(id_usuario))
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const { data: discenteData, error: discenteError } = await client
    .from('discentes')
    .select('curso')
    .eq('id_usuario', Number(id_usuario))
    .maybeSingle();

  if (discenteError) throw discenteError;
  return { ...data, curso: discenteData?.curso || '' };
}

export async function getUserById(id_usuario) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('usuarios')
    .select('*')
    .eq('id_usuario', Number(id_usuario))
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  let specificData = {};
  if (data.tipo_usuario === 'Discente') {
    const { data: discenteData } = await client.from('discentes').select('curso').eq('id_usuario', Number(id_usuario)).maybeSingle();
    specificData = discenteData || {};
  }

  if (data.tipo_usuario === 'Docente') {
    const { data: docenteData } = await client.from('docentes').select('CNDB').eq('id_usuario', Number(id_usuario)).maybeSingle();
    specificData = docenteData || {};
  }

  if (data.tipo_usuario === 'Servidor') {
    const { data: servidorData } = await client.from('servidores').select('cpf').eq('id_usuario', Number(id_usuario)).maybeSingle();
    specificData = servidorData || {};
  }

  return {
    ...data,
    ...specificData,
    interesses: await getUserInterests(id_usuario),
  };
}

export async function updateUserProfile(id_usuario, payload = {}) {
  const userId = Number(id_usuario);
  const name = normalizeText(payload.nome_completo);
  const email = normalizeText(payload.email_institucional).toLowerCase();
  const matricula = normalizeText(payload.matricula);

  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error('Usuário não autenticado.');
  if (!name || !email.includes('@')) throw new Error('Informe seu nome e um e-mail válido.');

  const client = getSupabaseClient();
  const currentUser = await getUserById(userId);
  if (!currentUser) throw new Error('Usuário não encontrado.');

  const specificColumn = currentUser.tipo_usuario === 'Discente'
    ? 'curso'
    : currentUser.tipo_usuario === 'Docente'
      ? 'CNDB'
      : 'cpf';
  const specificValue = normalizeText(payload[specificColumn]);
  if (!specificValue) throw new Error('Preencha o dado específico do seu perfil.');

  const { data: emailConflict } = await client
    .from('usuarios')
    .select('id_usuario')
    .eq('email_institucional', email)
    .neq('id_usuario', userId)
    .maybeSingle();

  if (emailConflict) throw new Error('E-mail institucional já cadastrado.');

  if (matricula) {
    const { data: matriculaConflict } = await client
      .from('usuarios')
      .select('id_usuario')
      .eq('matricula', matricula)
      .neq('id_usuario', userId)
      .maybeSingle();

    if (matriculaConflict) throw new Error('Matrícula já cadastrada.');
  }

  const { error: userError } = await client
    .from('usuarios')
    .update({
      nome_completo: name,
      email_institucional: email,
      matricula: matricula || null,
    })
    .eq('id_usuario', userId);

  if (userError) throw userError;

  const table = currentUser.tipo_usuario === 'Discente'
    ? 'discentes'
    : currentUser.tipo_usuario === 'Docente'
      ? 'docentes'
      : 'servidores';

  const { data: rowExists } = await client
    .from(table)
    .select('id_usuario')
    .eq('id_usuario', userId)
    .maybeSingle();

  if (rowExists) {
    const { error: profileError } = await client
      .from(table)
      .update({ [specificColumn]: currentUser.tipo_usuario === 'Docente' ? Number(specificValue) : specificValue })
      .eq('id_usuario', userId);

    if (profileError) throw profileError;
  } else {
    const { error: profileError } = await client
      .from(table)
      .insert({ id_usuario: userId, [specificColumn]: currentUser.tipo_usuario === 'Docente' ? Number(specificValue) : specificValue });

    if (profileError) throw profileError;
  }

  return getUserById(userId);
}

export async function createEvent(payload = {}) {
  const event = normalizeEventPayload(payload);
  const organizer = await getUserById(event.id_organizador_principal);
  if (!organizer) throw new Error('O usuário organizador não foi encontrado.');

  const recipientIds = event.notifyUserIds.filter((id) => id !== event.id_organizador_principal);
  let recipients = [];
  if (recipientIds.length) {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('usuarios')
      .select('id_usuario')
      .in('id_usuario', recipientIds);

    if (error) throw error;
    recipients = data || [];
    if (recipients.length !== recipientIds.length) {
      throw new Error('Um ou mais destinatários selecionados não foram encontrados.');
    }
  }

  const autoConfirmed = ['Docente', 'Servidor'].includes(organizer.tipo_usuario);
  const createdAt = new Date().toISOString();
  const client = getSupabaseClient();

  const { data: savedEvent, error } = await client
    .from('eventos')
    .insert({
      titulo: event.titulo,
      descricao: event.descricao,
      data_evento: event.data_evento,
      horario: event.horario,
      local: event.local,
      vagas_disponiveis: event.vagas_disponiveis,
      colaboradores_disponiveis: event.colaboradores_disponiveis,
      suporte_terceiros: event.suporte_terceiros,
      suporte_detalhes: event.suporte_detalhes || null,
      interesses: event.interesses,
      status: autoConfirmed ? 'Confirmado' : 'Pendente',
      id_confirmador: autoConfirmed ? organizer.id_usuario : null,
      data_confirmacao: autoConfirmed ? createdAt : null,
      data_criacao: createdAt,
      id_organizador_principal: event.id_organizador_principal,
    })
    .select('*')
    .single();

  if (error) throw error;

  const message = autoConfirmed
    ? `Seu evento "${savedEvent.titulo}" foi publicado e confirmado automaticamente.`
    : `Seu evento "${savedEvent.titulo}" foi publicado e está aguardando confirmação.`;

  await createNotification(event.id_organizador_principal, message);
  const recipientMessage = `Novo evento de ${organizer.nome_completo}: "${savedEvent.titulo}" em ${savedEvent.data_evento} às ${savedEvent.horario}.`;
  await Promise.all(recipients.map((recipient) => createNotification(recipient.id_usuario, recipientMessage)));

  if (!autoConfirmed) {
    await notifyAuthorities(`Novo evento de ${organizer.nome_completo}: "${savedEvent.titulo}" aguarda confirmação.`);
  }

  return {
    ...savedEvent,
    nome_organizador: organizer.nome_completo,
    tipo_organizador: organizer.tipo_usuario,
    nome_confirmador: autoConfirmed ? organizer.nome_completo : '',
  };
}

export async function getEvents() {
  const client = getSupabaseClient();
  const { data: events, error } = await client
    .from('eventos')
    .select('*')
    .order('data_evento', { ascending: true })
    .order('horario', { ascending: true });

  if (error) throw error;

  const uniqueUserIds = [...new Set((events || []).flatMap((event) => [
    event.id_organizador_principal,
    event.id_confirmador,
    event.id_rejeitador,
  ]).filter(Boolean).map(Number))];

  const users = await fetchUsersByIds(uniqueUserIds);

  const { data: subscriptionsData } = await client.from('inscricoes_evento').select('id_evento');

  return (events || []).map((event) => ({
    ...event,
    nome_organizador: users[Number(event.id_organizador_principal)]?.nome_completo || '',
    tipo_organizador: users[Number(event.id_organizador_principal)]?.tipo_usuario || '',
    nome_confirmador: users[Number(event.id_confirmador)]?.nome_completo || '',
    nome_rejeitador: users[Number(event.id_rejeitador)]?.nome_completo || '',
    total_inscritos: (subscriptionsData || []).filter((subscription) => Number(subscription.id_evento) === Number(event.id_evento)).length,
  }));
}

export async function getUserEventActivity(id_usuario) {
  const userId = Number(id_usuario);
  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error('Usuário inválido.');

  const client = getSupabaseClient();
  const [subscriptionsResult, waitlistResult] = await Promise.all([
    client
      .from('inscricoes_evento')
      .select('id_evento, tipo_inscricao')
      .eq('id_usuario', userId),
    client
      .from('lista_espera_evento')
      .select('id_evento, tipo_inscricao')
      .eq('id_usuario', userId),
  ]);

  if (subscriptionsResult.error) throw subscriptionsResult.error;
  if (waitlistResult.error) throw waitlistResult.error;

  return {
    inscricoes: subscriptionsResult.data || [],
    lista_espera: waitlistResult.data || [],
  };
}

export async function getEventSubscribers(id_evento) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('inscricoes_evento')
    .select('*')
    .eq('id_evento', Number(id_evento))
    .order('id_usuario', { ascending: true });

  if (error) throw error;
  if (!data?.length) return [];

  const users = await fetchUsersByIds(data.map((subscription) => subscription.id_usuario));
  return data
    .map((subscription) => ({
      ...subscription,
      nome_completo: users[Number(subscription.id_usuario)]?.nome_completo || 'Usuário',
      tipo_usuario: users[Number(subscription.id_usuario)]?.tipo_usuario || '',
    }))
    .sort((first, second) => String(first.nome_completo).localeCompare(String(second.nome_completo)));
}

export async function getEventSubscriberReport(id_evento, requesterId) {
  const eventId = Number(id_evento);
  const userId = Number(requesterId);
  if (!Number.isSafeInteger(eventId) || eventId < 1) throw new Error('Evento inválido.');
  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error('Usuário não autenticado.');

  const client = getSupabaseClient();
  const { data: event, error: eventError } = await client
    .from('eventos')
    .select('id_evento, id_organizador_principal')
    .eq('id_evento', eventId)
    .maybeSingle();

  if (eventError) throw eventError;
  if (!event) throw new Error('Não foi possível localizar este evento.');
  if (Number(event.id_organizador_principal) !== userId) {
    throw new Error('Somente o organizador deste evento pode exportar os inscritos.');
  }

  const { data: subscriptions, error: subscriptionsError } = await client
    .from('inscricoes_evento')
    .select('id_usuario, tipo_inscricao')
    .eq('id_evento', eventId);

  if (subscriptionsError) throw subscriptionsError;
  if (!subscriptions?.length) return [];

  const userIds = [...new Set(subscriptions.map((subscription) => Number(subscription.id_usuario)))];
  const [usersResult, servidoresResult] = await Promise.all([
    client.from('usuarios').select('id_usuario, nome_completo, tipo_usuario, matricula').in('id_usuario', userIds),
    client.from('servidores').select('id_usuario, cpf').in('id_usuario', userIds),
  ]);

  if (usersResult.error) throw usersResult.error;
  if (servidoresResult.error) throw servidoresResult.error;

  const usersById = new Map((usersResult.data || []).map((user) => [Number(user.id_usuario), user]));
  const cpfById = new Map((servidoresResult.data || []).map((profile) => [Number(profile.id_usuario), profile.cpf]));

  return subscriptions
    .map((subscription) => {
      const subscriberId = Number(subscription.id_usuario);
      const user = usersById.get(subscriberId);
      const role = user?.tipo_usuario || '';
      return {
        nome_completo: user?.nome_completo || 'Usuário',
        tipo_usuario: role,
        tipo_inscricao: subscription.tipo_inscricao || 'Participante',
        matricula: role === 'Discente' ? user?.matricula || '' : '',
        cpf: role === 'Servidor' ? cpfById.get(subscriberId) || '' : '',
        CNDB: '',
      };
    })
    .sort((first, second) => String(first.nome_completo).localeCompare(String(second.nome_completo)));
}

export async function getEventWaitlist(id_evento) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('lista_espera_evento')
    .select('*')
    .eq('id_evento', Number(id_evento))
    .order('id_espera', { ascending: true });

  if (error) throw error;
  if (!data?.length) return [];

  const users = await fetchUsersByIds(data.map((entry) => entry.id_usuario));
  const positionsByType = {};
  return data.map((entry) => {
    positionsByType[entry.tipo_inscricao] = (positionsByType[entry.tipo_inscricao] || 0) + 1;
    return {
      ...entry,
      posicao: positionsByType[entry.tipo_inscricao],
      nome_completo: users[Number(entry.id_usuario)]?.nome_completo || 'Usuário',
      tipo_usuario: users[Number(entry.id_usuario)]?.tipo_usuario || '',
    };
  });
}

export async function getEventById(id_evento) {
  const eventId = Number(id_evento);
  const client = getSupabaseClient();
  const { data: event, error } = await client.from('eventos').select('*').eq('id_evento', eventId).maybeSingle();

  if (error) throw error;
  if (!event) return null;

  const users = await fetchUsersByIds([
    event.id_organizador_principal,
    event.id_confirmador,
    event.id_rejeitador,
  ]);

  const { data: subscriptionsData, error: subscriptionsError } = await client
    .from('inscricoes_evento')
    .select('id_usuario')
    .eq('id_evento', eventId);
  if (subscriptionsError) throw subscriptionsError;

  return {
    ...event,
    nome_organizador: users[Number(event.id_organizador_principal)]?.nome_completo || '',
    tipo_organizador: users[Number(event.id_organizador_principal)]?.tipo_usuario || '',
    nome_confirmador: users[Number(event.id_confirmador)]?.nome_completo || '',
    nome_rejeitador: users[Number(event.id_rejeitador)]?.nome_completo || '',
    total_inscritos: subscriptionsData?.length || 0,
    inscricoes: await getEventSubscribers(eventId),
    lista_espera: await getEventWaitlist(eventId),
  };
}

export async function subscribeToEvent(payload = {}) {
  const eventId = Number(payload.id_evento);
  const userId = Number(payload.id_usuario);
  const tipoInscricao = normalizeText(payload.tipo_inscricao || 'Participante');
  const justificativaContribuicao = normalizeText(payload.justificativa_contribuicao || '');

  if (!Number.isSafeInteger(eventId) || eventId < 1) throw new Error('Evento inválido.');
  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error('Usuário inválido.');
  if (!['Participante', 'Colaborador'].includes(tipoInscricao)) throw new Error('Selecione um tipo de inscrição válido.');

  const client = getSupabaseClient();
  const { data: user, error: userError } = await client.from('usuarios').select('id_usuario, tipo_usuario').eq('id_usuario', userId).maybeSingle();
  if (userError) throw userError;
  if (!user) throw new Error('Usuário não encontrado.');

  const { data: event, error: eventError } = await client.from('eventos').select('*').eq('id_evento', eventId).maybeSingle();
  if (eventError) throw eventError;
  if (!event) throw new Error('Evento não encontrado.');
  if (event.status !== 'Confirmado') throw new Error('Somente eventos confirmados aceitam inscrições.');
  if (Number(event.id_organizador_principal) === userId) throw new Error('O organizador não pode se inscrever no próprio evento.');

  const { data: alreadyRegistered } = await client
    .from('inscricoes_evento')
    .select('id_usuario')
    .eq('id_evento', eventId)
    .eq('id_usuario', userId)
    .maybeSingle();

  if (alreadyRegistered) throw new Error('Você já está inscrito neste evento.');
  const { data: alreadyWaiting, error: waitlistError } = await client
    .from('lista_espera_evento')
    .select('id_espera')
    .eq('id_evento', eventId)
    .eq('id_usuario', userId)
    .maybeSingle();
  if (waitlistError) throw waitlistError;
  if (alreadyWaiting) throw new Error('Você já está na lista de espera deste evento.');

  const remainingSpots = Number(event.vagas_disponiveis || 0);
  const remainingCollaborators = Number(event.colaboradores_disponiveis || 0);
  if (tipoInscricao === 'Colaborador' && Number(event.suporte_terceiros) !== 1) {
    throw new Error('Este evento não aceita inscrições de colaboradores.');
  }
  if ((tipoInscricao === 'Colaborador' ? remainingCollaborators : remainingSpots) < 1) {
    throw new Error(tipoInscricao === 'Colaborador'
      ? 'A quantidade de colaboradores deste evento já foi preenchida.'
      : 'Este evento já está lotado.');
  }

  const { error: insertError } = await client.from('inscricoes_evento').insert({
    id_usuario: userId,
    id_evento: eventId,
    tipo_inscricao: tipoInscricao,
    justificativa_contribuicao: justificativaContribuicao || null,
    presenca_confirmada: 0,
  });

  if (insertError) throw insertError;

  const nextValues = tipoInscricao === 'Colaborador'
    ? { colaboradores_disponiveis: Math.max(0, remainingCollaborators - 1) }
    : { vagas_disponiveis: Math.max(0, remainingSpots - 1) };
  const { error: updateError } = await client.from('eventos').update(nextValues).eq('id_evento', eventId);
  if (updateError) throw updateError;

  await createNotification(userId, `Sua inscrição no evento "${event.titulo}" foi registrada com sucesso.`);
  return getEventById(eventId);
}

export async function joinEventWaitlist(payload = {}) {
  const eventId = Number(payload.id_evento);
  const userId = Number(payload.id_usuario);
  const tipoInscricao = normalizeText(payload.tipo_inscricao || 'Participante');
  const justificativaContribuicao = normalizeText(payload.justificativa_contribuicao || '');

  if (!Number.isSafeInteger(eventId) || eventId < 1) throw new Error('Evento inválido.');
  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error('Usuário inválido.');
  if (!['Participante', 'Colaborador'].includes(tipoInscricao)) {
    throw new Error('Selecione um tipo de inscrição válido.');
  }

  const client = getSupabaseClient();
  const { data: user, error: userError } = await client
    .from('usuarios')
    .select('id_usuario')
    .eq('id_usuario', userId)
    .maybeSingle();
  if (userError) throw userError;
  if (!user) throw new Error('Usuário não encontrado.');

  const { data: event, error: eventError } = await client
    .from('eventos')
    .select('*')
    .eq('id_evento', eventId)
    .maybeSingle();
  if (eventError) throw eventError;
  if (!event) throw new Error('Evento não encontrado.');
  if (event.status !== 'Confirmado') throw new Error('Somente eventos confirmados aceitam inscrições.');
  if (Number(event.id_organizador_principal) === userId) {
    throw new Error('O organizador não pode entrar na lista de espera do próprio evento.');
  }
  if (tipoInscricao === 'Colaborador' && Number(event.suporte_terceiros) !== 1) {
    throw new Error('Este evento não aceita inscrições de colaboradores.');
  }

  const { data: alreadyRegistered, error: registrationError } = await client
    .from('inscricoes_evento')
    .select('id_usuario')
    .eq('id_evento', eventId)
    .eq('id_usuario', userId)
    .maybeSingle();
  if (registrationError) throw registrationError;
  if (alreadyRegistered) throw new Error('Você já está inscrito neste evento.');

  const { data: existingEntry, error: existingEntryError } = await client
    .from('lista_espera_evento')
    .select('id_espera')
    .eq('id_evento', eventId)
    .eq('id_usuario', userId)
    .maybeSingle();
  if (existingEntryError) throw existingEntryError;
  if (existingEntry) throw new Error('Você já está na lista de espera deste evento.');

  const remainingSpots = tipoInscricao === 'Colaborador'
    ? Number(event.colaboradores_disponiveis || 0)
    : Number(event.vagas_disponiveis || 0);
  if (remainingSpots > 0) throw new Error('Ainda há vagas disponíveis. Faça sua inscrição normalmente.');

  const { error: insertError } = await client.from('lista_espera_evento').insert({
    id_usuario: userId,
    id_evento: eventId,
    tipo_inscricao: tipoInscricao,
    justificativa_contribuicao: justificativaContribuicao || null,
  });
  if (insertError) throw insertError;

  await createNotification(
    userId,
    `Você entrou na lista de espera de "${event.titulo}". Consulte os detalhes do evento para acompanhar sua posição.`
  );
  return getEventById(eventId);
}

export async function leaveEventWaitlist(payload = {}) {
  const eventId = Number(payload.id_evento);
  const userId = Number(payload.id_usuario);
  if (!Number.isSafeInteger(eventId) || eventId < 1 || !Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Evento ou usuário inválido.');
  }

  const client = getSupabaseClient();
  const { data: entry, error: lookupError } = await client
    .from('lista_espera_evento')
    .select('id_espera')
    .eq('id_evento', eventId)
    .eq('id_usuario', userId)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (!entry) throw new Error('Você não está na lista de espera deste evento.');

  const { error } = await client
    .from('lista_espera_evento')
    .delete()
    .eq('id_espera', entry.id_espera);
  if (error) throw error;
  return getEventById(eventId);
}

export async function cancelEventRegistration(payload = {}) {
  const eventId = Number(payload.id_evento);
  const userId = Number(payload.id_usuario);
  if (!Number.isSafeInteger(eventId) || eventId < 1 || !Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Evento ou usuário inválido.');
  }

  const client = getSupabaseClient();
  const { data: subscription, error: lookupError } = await client
    .from('inscricoes_evento')
    .select('tipo_inscricao, justificativa_contribuicao')
    .eq('id_evento', eventId)
    .eq('id_usuario', userId)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (!subscription) throw new Error('Você não está inscrito neste evento.');

  const { data: event, error: eventError } = await client
    .from('eventos')
    .select('titulo, status')
    .eq('id_evento', eventId)
    .maybeSingle();
  if (eventError) throw eventError;
  if (!event) throw new Error('Evento não encontrado.');

  const { error: deleteError } = await client
    .from('inscricoes_evento')
    .delete()
    .eq('id_evento', eventId)
    .eq('id_usuario', userId);
  if (deleteError) throw deleteError;

  const capacityColumn = subscription.tipo_inscricao === 'Colaborador'
    ? 'colaboradores_disponiveis'
    : 'vagas_disponiveis';

  const { data: nextWaiter, error: queueError } = event.status === 'Confirmado'
    ? await client
      .from('lista_espera_evento')
      .select('id_espera, id_usuario, tipo_inscricao, justificativa_contribuicao')
      .eq('id_evento', eventId)
      .eq('tipo_inscricao', subscription.tipo_inscricao)
      .order('id_espera', { ascending: true })
      .limit(1)
      .maybeSingle()
    : { data: null, error: null };
  if (queueError) throw queueError;

  if (nextWaiter) {
    const { error: insertError } = await client.from('inscricoes_evento').insert({
      id_usuario: nextWaiter.id_usuario,
      id_evento: eventId,
      tipo_inscricao: nextWaiter.tipo_inscricao,
      justificativa_contribuicao: nextWaiter.justificativa_contribuicao,
      presenca_confirmada: 0,
    });
    if (insertError) throw insertError;

    const { error: queueDeleteError } = await client
      .from('lista_espera_evento')
      .delete()
      .eq('id_espera', nextWaiter.id_espera);
    if (queueDeleteError) throw queueDeleteError;
  } else {
    const { data: currentEvent, error: currentEventError } = await client
      .from('eventos')
      .select(capacityColumn)
      .eq('id_evento', eventId)
      .single();
    if (currentEventError) throw currentEventError;
    const { error: updateError } = await client
      .from('eventos')
      .update({ [capacityColumn]: Number(currentEvent[capacityColumn] || 0) + 1 })
      .eq('id_evento', eventId);
    if (updateError) throw updateError;
  }

  const notificationTimestamp = new Date().toISOString();
  const notificationRows = [{
    id_usuario: userId,
    mensagem: `Sua inscrição no evento "${event.titulo}" foi cancelada.`,
    data_envio: notificationTimestamp,
    lida: 0,
  }];
  if (nextWaiter) {
    notificationRows.push({
      id_usuario: nextWaiter.id_usuario,
      mensagem: `Uma vaga foi liberada em "${event.titulo}" e sua inscrição foi confirmada.`,
      data_envio: notificationTimestamp,
      lida: 0,
    });
  }

  let notificationError;
  try {
    const { error: notificationInsertError } = await client
      .from('notificacoes')
      .insert(notificationRows);
    if (notificationInsertError) throw notificationInsertError;
  } catch (error) {
    notificationError = error.message || String(error);
  }

  const updatedEvent = await getEventById(eventId);
  return {
    ...updatedEvent,
    ...(notificationError ? { notificationError } : {}),
  };
}

export async function confirmEvent(id_evento, id_usuario) {
  const eventId = Number(id_evento);
  const userId = Number(id_usuario);
  const client = getSupabaseClient();

  if (!Number.isSafeInteger(eventId) || eventId < 1 || !Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Evento ou usuário inválido.');
  }

  const { data: confirmer } = await client
    .from('usuarios')
    .select('id_usuario, nome_completo, tipo_usuario')
    .eq('id_usuario', userId)
    .in('tipo_usuario', ['Docente', 'Servidor'])
    .maybeSingle();

  if (!confirmer) throw new Error('Somente docentes e servidores podem confirmar eventos.');

  const { data: event } = await client
    .from('eventos')
    .select('*, usuarios!id_organizador_principal(tipo_usuario)')
    .eq('id_evento', eventId)
    .in('status', ['Pendente', 'Adiado'])
    .maybeSingle();

  if (!event) throw new Error('Evento não encontrado ou já confirmado.');

  if (event.usuarios?.tipo_usuario !== 'Discente') {
    throw new Error('Eventos criados por autoridades não precisam de confirmação.');
  }

  const confirmedAt = new Date().toISOString();
  const { data: updatedEvent, error } = await client
    .from('eventos')
    .update({
      status: 'Confirmado',
      id_confirmador: userId,
      data_confirmacao: confirmedAt,
      id_rejeitador: null,
      data_rejeicao: null,
    })
    .eq('id_evento', eventId)
    .select('*')
    .single();

  if (error) throw error;
  await createNotification(event.id_organizador_principal, `Seu evento "${event.titulo}" foi confirmado por ${confirmer.nome_completo}.`);
  await createNotification(userId, `Você confirmou o evento "${event.titulo}".`);
  return { ...updatedEvent, nome_organizador: event.usuarios?.nome_completo || '', nome_confirmador: confirmer.nome_completo };
}

export async function rejectEvent(id_evento, id_usuario, justification) {
  const eventId = Number(id_evento);
  const userId = Number(id_usuario);
  const reason = normalizeText(justification);

  if (!Number.isSafeInteger(eventId) || eventId < 1 || !Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Evento ou usuário inválido.');
  }

  if (!reason) throw new Error('Informe uma justificativa para recusar o evento.');

  const client = getSupabaseClient();
  const { data: rejecter } = await client
    .from('usuarios')
    .select('id_usuario, nome_completo')
    .eq('id_usuario', userId)
    .in('tipo_usuario', ['Docente', 'Servidor'])
    .maybeSingle();

  if (!rejecter) throw new Error('Somente docentes e servidores podem recusar eventos.');

  const { data: event } = await client
    .from('eventos')
    .select('*')
    .eq('id_evento', eventId)
    .in('status', ['Pendente', 'Adiado'])
    .maybeSingle();

  if (!event) throw new Error('Evento não encontrado ou já analisado.');

  const organizer = await getUserById(event.id_organizador_principal);
  if (!organizer || organizer.tipo_usuario !== 'Discente') {
    throw new Error('Eventos criados por autoridades não precisam de confirmação.');
  }

  const rejectedAt = new Date().toISOString();
  const { data: updatedEvent } = await client
    .from('eventos')
    .update({
      status: 'Cancelado',
      justificativa_status: reason,
      id_rejeitador: userId,
      data_rejeicao: rejectedAt,
    })
    .eq('id_evento', eventId)
    .select('*')
    .single();

  await createNotification(event.id_organizador_principal, `A criação do evento "${event.titulo}" foi recusada por ${rejecter.nome_completo}. Motivo: ${reason}`);
  await createNotification(userId, `Você recusou a criação do evento "${event.titulo}".`);

  return { ...updatedEvent, nome_rejeitador: rejecter.nome_completo };
}

export async function updateEventStatus(id_evento, id_usuario, action, payload = {}) {
  const eventId = Number(id_evento);
  const userId = Number(id_usuario);
  const normalizedAction = String(action || '').trim();
  const justification = normalizeText(payload.justification);

  if (!Number.isSafeInteger(eventId) || eventId < 1 || !Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Evento ou usuário inválido.');
  }

  if (!['cancel', 'reschedule'].includes(normalizedAction)) {
    throw new Error('Ação de evento inválida.');
  }

  const client = getSupabaseClient();
  const { data: event, error: eventError } = await client.from('eventos').select('*').eq('id_evento', eventId).maybeSingle();
  if (eventError) throw eventError;
  if (!event) throw new Error('Evento não encontrado.');

  if (normalizedAction === 'cancel') {
    const { data: updatedEvent, error } = await client
      .from('eventos')
      .update({ status: 'Cancelado', justificativa_status: justification || 'Evento cancelado pelo organizador.' })
      .eq('id_evento', eventId)
      .select('*')
      .single();

    if (error) throw error;
    await createNotification(event.id_organizador_principal, `O evento "${event.titulo}" foi cancelado.`);
    return updatedEvent;
  }

  const date = normalizeText(payload.date);
  const time = normalizeText(payload.time);
  if (!date || !time) throw new Error('Informe a nova data e o novo horário do evento.');

  const { data: updatedEvent, error } = await client
    .from('eventos')
    .update({
      data_evento: date,
      horario: time,
      status: 'Adiado',
      justificativa_status: justification || 'Evento remarcado pelo organizador.',
    })
    .eq('id_evento', eventId)
    .select('*')
    .single();

  if (error) throw error;
  await createNotification(event.id_organizador_principal, `O evento "${event.titulo}" foi remarcado para ${date} às ${time}.`);
  return updatedEvent;
}

export async function getNotifications(id_usuario) {
  const client = getSupabaseClient();
  const { data, error } = await client
    .from('notificacoes')
    .select('*')
    .eq('id_usuario', Number(id_usuario))
    .order('data_envio', { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function markNotificationAsRead(id_notificacao, id_usuario) {
  const client = getSupabaseClient();
  const { error } = await client
    .from('notificacoes')
    .update({ lida: 1 })
    .eq('id_notificacao', Number(id_notificacao))
    .eq('id_usuario', Number(id_usuario));

  if (error) throw error;
}

export async function markAllNotificationsAsRead(id_usuario) {
  const client = getSupabaseClient();
  const { error } = await client
    .from('notificacoes')
    .update({ lida: 1 })
    .eq('id_usuario', Number(id_usuario));

  if (error) throw error;
}

export default {
  initDatabase,
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  createEvent,
  getEvents,
  getEventSubscribers,
  getEventById,
  subscribeToEvent,
  rejectEvent,
  confirmEvent,
  updateEventStatus,
  normalizeRegistrationPayload,
  validateRegistrationPayload,
  registerUser,
  registerDiscente,
  registerDocente,
  registerServidor,
  loginDiscente,
  loginUser,
  getUserInterests,
  updateUserInterests,
  getDiscenteById,
  getUserById,
  updateUserProfile,
};
