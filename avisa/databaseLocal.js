import * as SQLite from 'expo-sqlite';
import { Platform } from 'react-native';
import { sendEventPushNotifications as sendExpoEventPushNotifications } from './services/pushNotifications';

let db;
const WEB_USERS_KEY = 'meuavisa.usuarios';
const WEB_INTERESTS_KEY = 'meuavisa.interesses';
const WEB_EVENTS_KEY = 'meuavisa.eventos';
const WEB_NOTIFICATIONS_KEY = 'meuavisa.notificacoes';
const WEB_SUBSCRIPTIONS_KEY = 'meuavisa.inscricoes_evento';
const WEB_WAITLIST_KEY = 'meuavisa.lista_espera_evento';

function getDatabase() {
  if (Platform.OS === 'web') {
    throw new Error('O banco local está disponível apenas no aplicativo mobile.');
  }

  if (!db) {
    db = SQLite.openDatabaseSync('meuavisa.db');
  }

  return db;
}

function getWebUsers() {
  return JSON.parse(window.localStorage.getItem(WEB_USERS_KEY) || '[]');
}

function saveWebUsers(users) {
  window.localStorage.setItem(WEB_USERS_KEY, JSON.stringify(users));
}

export function initDatabase() {
  if (Platform.OS === 'web') {
    return;
  }

  getDatabase().execSync(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS usuarios (
      id_usuario INTEGER PRIMARY KEY AUTOINCREMENT,
      nome_completo TEXT NOT NULL,
      email_institucional TEXT UNIQUE NOT NULL,
      matricula TEXT UNIQUE,
      senha TEXT NOT NULL,
      tipo_usuario TEXT NOT NULL CHECK (tipo_usuario IN ('Discente', 'Docente', 'Servidor')),
      expo_push_token TEXT,
      data_cadastro TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS discentes (
      id_usuario INTEGER PRIMARY KEY,
      curso TEXT NOT NULL,
      FOREIGN KEY (id_usuario) REFERENCES usuarios (id_usuario) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS docentes (
      id_usuario INTEGER PRIMARY KEY,
      CNDB INTEGER NOT NULL,
      FOREIGN KEY (id_usuario) REFERENCES usuarios (id_usuario) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS servidores (
      id_usuario INTEGER PRIMARY KEY,
      cpf TEXT NOT NULL,
      FOREIGN KEY (id_usuario) REFERENCES usuarios (id_usuario) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS eventos (
      id_evento INTEGER PRIMARY KEY AUTOINCREMENT,
      titulo TEXT NOT NULL,
      descricao TEXT NOT NULL,
      interesses TEXT NOT NULL DEFAULT '[]',
      data_evento TEXT NOT NULL,
      horario TEXT NOT NULL,
      local TEXT NOT NULL,
      vagas_disponiveis INTEGER,
      colaboradores_disponiveis INTEGER NOT NULL DEFAULT 0,
      suporte_terceiros INTEGER NOT NULL DEFAULT 0 CHECK (suporte_terceiros IN (0, 1)),
      suporte_detalhes TEXT,
      status TEXT NOT NULL DEFAULT 'Pendente'
        CHECK (status IN ('Pendente', 'Confirmado', 'Cancelado', 'Adiado')),
      justificativa_status TEXT,
      id_confirmador INTEGER,
      data_confirmacao TEXT,
      id_rejeitador INTEGER,
      data_rejeicao TEXT,
      data_criacao TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      id_organizador_principal INTEGER NOT NULL,
      FOREIGN KEY (id_organizador_principal) REFERENCES usuarios (id_usuario),
      FOREIGN KEY (id_confirmador) REFERENCES usuarios (id_usuario)
    );

    CREATE TABLE IF NOT EXISTS solicitacoes_evento (
      id_solicitacao INTEGER PRIMARY KEY AUTOINCREMENT,
      id_evento INTEGER,
      id_discente INTEGER,
      id_avaliador INTEGER,
      status_solicitacao TEXT NOT NULL DEFAULT 'Pendente'
        CHECK (status_solicitacao IN ('Pendente', 'Aceito', 'Recusado')),
      motivo_recusa TEXT,
      data_solicitacao TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (id_evento) REFERENCES eventos (id_evento),
      FOREIGN KEY (id_discente) REFERENCES usuarios (id_usuario),
      FOREIGN KEY (id_avaliador) REFERENCES usuarios (id_usuario)
    );

    CREATE TABLE IF NOT EXISTS inscricoes_evento (
      id_usuario INTEGER NOT NULL,
      id_evento INTEGER NOT NULL,
      tipo_inscricao TEXT NOT NULL CHECK (tipo_inscricao IN ('Participante', 'Colaborador')),
      justificativa_contribuicao TEXT,
      presenca_confirmada INTEGER NOT NULL DEFAULT 0 CHECK (presenca_confirmada IN (0, 1)),
      PRIMARY KEY (id_usuario, id_evento),
      FOREIGN KEY (id_usuario) REFERENCES usuarios (id_usuario),
      FOREIGN KEY (id_evento) REFERENCES eventos (id_evento)
    );

    CREATE TABLE IF NOT EXISTS lista_espera_evento (
      id_espera INTEGER PRIMARY KEY AUTOINCREMENT,
      id_usuario INTEGER NOT NULL,
      id_evento INTEGER NOT NULL,
      tipo_inscricao TEXT NOT NULL CHECK (tipo_inscricao IN ('Participante', 'Colaborador')),
      justificativa_contribuicao TEXT,
      data_entrada TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (id_usuario, id_evento),
      FOREIGN KEY (id_usuario) REFERENCES usuarios (id_usuario),
      FOREIGN KEY (id_evento) REFERENCES eventos (id_evento)
    );

    CREATE TABLE IF NOT EXISTS notificacoes (
      id_notificacao INTEGER PRIMARY KEY AUTOINCREMENT,
      id_usuario INTEGER,
      mensagem TEXT NOT NULL,
      data_envio TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      lida INTEGER NOT NULL DEFAULT 0 CHECK (lida IN (0, 1)),
      FOREIGN KEY (id_usuario) REFERENCES usuarios (id_usuario)
    );

    CREATE TABLE IF NOT EXISTS usuario_interesses (
      id_usuario INTEGER NOT NULL,
      interesse TEXT NOT NULL,
      PRIMARY KEY (id_usuario, interesse),
      FOREIGN KEY (id_usuario) REFERENCES usuarios (id_usuario) ON DELETE CASCADE
    );
  `);

  const userColumns = getDatabase().getAllSync('PRAGMA table_info(usuarios)');
  if (!userColumns.some((column) => column.name === 'expo_push_token')) {
    getDatabase().execSync('ALTER TABLE usuarios ADD COLUMN expo_push_token TEXT');
  }

  const eventColumns = getDatabase().getAllSync('PRAGMA table_info(eventos)');
  if (!eventColumns.some((column) => column.name === 'suporte_detalhes')) {
    getDatabase().execSync('ALTER TABLE eventos ADD COLUMN suporte_detalhes TEXT');
  }
  if (!eventColumns.some((column) => column.name === 'colaboradores_disponiveis')) {
    getDatabase().execSync('ALTER TABLE eventos ADD COLUMN colaboradores_disponiveis INTEGER NOT NULL DEFAULT 0');
  }
  if (!eventColumns.some((column) => column.name === 'data_criacao')) {
    getDatabase().execSync(`
      ALTER TABLE eventos ADD COLUMN data_criacao TEXT;
      UPDATE eventos SET data_criacao = CURRENT_TIMESTAMP WHERE data_criacao IS NULL;
    `);
  }
  if (!eventColumns.some((column) => column.name === 'justificativa_status')) {
    getDatabase().execSync('ALTER TABLE eventos ADD COLUMN justificativa_status TEXT');
  }
  if (!eventColumns.some((column) => column.name === 'id_confirmador')) {
    getDatabase().execSync('ALTER TABLE eventos ADD COLUMN id_confirmador INTEGER');
  }
  if (!eventColumns.some((column) => column.name === 'data_confirmacao')) {
    getDatabase().execSync('ALTER TABLE eventos ADD COLUMN data_confirmacao TEXT');
  }
  if (!eventColumns.some((column) => column.name === 'id_rejeitador')) {
    getDatabase().execSync('ALTER TABLE eventos ADD COLUMN id_rejeitador INTEGER');
  }
  if (!eventColumns.some((column) => column.name === 'data_rejeicao')) {
    getDatabase().execSync('ALTER TABLE eventos ADD COLUMN data_rejeicao TEXT');
  }
  if (!eventColumns.some((column) => column.name === 'interesses')) {
    getDatabase().execSync("ALTER TABLE eventos ADD COLUMN interesses TEXT NOT NULL DEFAULT '[]'");
  }
}

function getStoredEventInterests(value) {
  const interests = Array.isArray(value) ? value : JSON.parse(value || '[]');
  if (!Array.isArray(interests)) throw new Error('Os interesses associados ao evento estão inválidos.');
  return interests;
}

function normalizeEventPayload(payload) {
  const support = String(payload.support || '').trim();
  const spots = Number(payload.spots);
  const collaboratorSpots = Number(payload.collaboratorSpots);
  const normalized = {
    titulo: String(payload.title || '').trim(),
    descricao: String(payload.description || '').trim(),
    data_evento: String(payload.date || '').trim(),
    horario: String(payload.time || '').trim(),
    local: String(payload.location || '').trim(),
    suporte_terceiros: support === 'yes' ? 1 : support === 'no' ? 0 : null,
    suporte_detalhes: String(payload.supportDetails || '').trim(),
    vagas_disponiveis: spots,
    colaboradores_disponiveis: support === 'yes' ? collaboratorSpots : 0,
    interesses: [...new Set((Array.isArray(payload.eventInterests) ? payload.eventInterests : [])
      .map((interest) => String(interest ?? '').trim())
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

  const dateParts = normalized.data_evento.split('-').map(Number);
  const validDate = dateParts.length === 3
    && dateParts[0] > 0
    && dateParts[1] >= 1
    && dateParts[1] <= 12
    && dateParts[2] >= 1
    && dateParts[2] <= new Date(Date.UTC(dateParts[0], dateParts[1], 0)).getUTCDate();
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

function getWebEvents() {
  return JSON.parse(window.localStorage.getItem(WEB_EVENTS_KEY) || '[]');
}

function getWebNotifications() {
  return JSON.parse(window.localStorage.getItem(WEB_NOTIFICATIONS_KEY) || '[]');
}

function getWebSubscriptions() {
  return JSON.parse(window.localStorage.getItem(WEB_SUBSCRIPTIONS_KEY) || '[]');
}

function getWebWaitlist() {
  return JSON.parse(window.localStorage.getItem(WEB_WAITLIST_KEY) || '[]');
}

function saveWebSubscriptions(subscriptions) {
  window.localStorage.setItem(WEB_SUBSCRIPTIONS_KEY, JSON.stringify(subscriptions));
}

function saveWebWaitlist(waitlist) {
  window.localStorage.setItem(WEB_WAITLIST_KEY, JSON.stringify(waitlist));
}

function saveWebNotifications(notifications) {
  window.localStorage.setItem(WEB_NOTIFICATIONS_KEY, JSON.stringify(notifications));
}

function createNotification(id_usuario, mensagem) {
  const notification = {
    id_notificacao: Date.now(),
    id_usuario: Number(id_usuario),
    mensagem,
    data_envio: new Date().toISOString(),
    lida: 0,
  };

  if (Platform.OS === 'web') {
    saveWebNotifications([notification, ...getWebNotifications()]);
    return notification;
  }

  const database = getDatabase();
  const result = database.runSync(
    'INSERT INTO notificacoes (id_usuario, mensagem) VALUES (?, ?)',
    [notification.id_usuario, notification.mensagem]
  );

  return database.getFirstSync(
    'SELECT id_notificacao, id_usuario, mensagem, data_envio, lida FROM notificacoes WHERE id_notificacao = ?',
    [result.lastInsertRowId]
  );
}

function notifyAuthorities(mensagem) {
  if (Platform.OS === 'web') {
    getWebUsers()
      .filter((user) => ['Docente', 'Servidor'].includes(user.tipo_usuario))
      .forEach((user) => createNotification(user.id_usuario, mensagem));
    return;
  }

  getDatabase()
    .getAllSync("SELECT id_usuario FROM usuarios WHERE tipo_usuario IN ('Docente', 'Servidor')")
    .forEach((user) => createNotification(user.id_usuario, mensagem));
}

export function getNotifications(id_usuario) {
  const userId = Number(id_usuario);

  if (Platform.OS === 'web') {
    return getWebNotifications()
      .filter((notification) => Number(notification.id_usuario) === userId)
      .sort((first, second) => String(second.data_envio).localeCompare(String(first.data_envio)));
  }

  return getDatabase().getAllSync(
    `SELECT id_notificacao, id_usuario, mensagem, data_envio, lida
     FROM notificacoes
     WHERE id_usuario = ?
     ORDER BY datetime(data_envio) DESC, id_notificacao DESC`,
    [userId]
  );
}

export function markNotificationAsRead(id_notificacao, id_usuario) {
  const notificationId = Number(id_notificacao);
  const userId = Number(id_usuario);

  if (Platform.OS === 'web') {
    const notifications = getWebNotifications().map((notification) => (
      Number(notification.id_notificacao) === notificationId && Number(notification.id_usuario) === userId
        ? { ...notification, lida: 1 }
        : notification
    ));
    saveWebNotifications(notifications);
    return;
  }

  getDatabase().runSync(
    'UPDATE notificacoes SET lida = 1 WHERE id_notificacao = ? AND id_usuario = ?',
    [notificationId, userId]
  );
}

export function markAllNotificationsAsRead(id_usuario) {
  const userId = Number(id_usuario);

  if (Platform.OS === 'web') {
    const notifications = getWebNotifications().map((notification) => (
      Number(notification.id_usuario) === userId ? { ...notification, lida: 1 } : notification
    ));
    saveWebNotifications(notifications);
    return;
  }

  getDatabase().runSync('UPDATE notificacoes SET lida = 1 WHERE id_usuario = ?', [userId]);
}

export function createEvent(payload) {
  const event = normalizeEventPayload(payload);
  const recipientIds = event.notifyUserIds.filter((id) => id !== event.id_organizador_principal);

  if (Platform.OS === 'web') {
    const users = getWebUsers();
    const organizer = users.find((user) => user.id_usuario === event.id_organizador_principal);
    if (!organizer) throw new Error('O usuário organizador não foi encontrado.');
    const recipients = users.filter((user) => recipientIds.includes(Number(user.id_usuario)));
    if (recipients.length !== recipientIds.length) {
      throw new Error('Um ou mais destinatários selecionados não foram encontrados.');
    }

    const events = getWebEvents();
    const autoConfirmed = ['Docente', 'Servidor'].includes(organizer.tipo_usuario);
    const createdAt = new Date().toISOString();
    const { notifyUserIds, ...eventRecord } = event;
    const savedEvent = {
      ...eventRecord,
      interesses: getStoredEventInterests(eventRecord.interesses),
      id_evento: events.reduce((maxId, item) => Math.max(maxId, item.id_evento), 0) + 1,
      status: autoConfirmed ? 'Confirmado' : 'Pendente',
      id_confirmador: autoConfirmed ? organizer.id_usuario : null,
      data_confirmacao: autoConfirmed ? createdAt : null,
      data_criacao: createdAt,
      nome_organizador: organizer.nome_completo,
    };
    window.localStorage.setItem(WEB_EVENTS_KEY, JSON.stringify([savedEvent, ...events]));
    createNotification(
      event.id_organizador_principal,
      autoConfirmed
        ? `Seu evento "${savedEvent.titulo}" foi publicado e confirmado automaticamente.`
        : `Seu evento "${savedEvent.titulo}" foi publicado e está aguardando confirmação.`
    );
    recipients.forEach((recipient) => createNotification(
      recipient.id_usuario,
      `Novo evento de ${organizer.nome_completo}: "${savedEvent.titulo}" em ${savedEvent.data_evento} às ${savedEvent.horario}.`
    ));
    if (!autoConfirmed) {
      notifyAuthorities(`Novo evento de ${organizer.nome_completo}: "${savedEvent.titulo}" aguarda confirmação.`);
    }
    return savedEvent;
  }

  const database = getDatabase();
  const createdAt = new Date().toISOString();
  const organizer = database.getFirstSync(
    'SELECT id_usuario, nome_completo, tipo_usuario FROM usuarios WHERE id_usuario = ?',
    [event.id_organizador_principal]
  );
  if (!organizer) throw new Error('O usuário organizador não foi encontrado.');
  const recipients = recipientIds.length
    ? database.getAllSync(
      `SELECT id_usuario FROM usuarios WHERE id_usuario IN (${recipientIds.map(() => '?').join(', ')})`,
      recipientIds
    )
    : [];
  if (recipients.length !== recipientIds.length) {
    throw new Error('Um ou mais destinatários selecionados não foram encontrados.');
  }
  const autoConfirmed = ['Docente', 'Servidor'].includes(organizer.tipo_usuario);

  const result = database.runSync(
    `INSERT INTO eventos (
       titulo, descricao, interesses, data_evento, horario, local, vagas_disponiveis, colaboradores_disponiveis,
       suporte_terceiros, suporte_detalhes, status, id_confirmador, data_confirmacao,
       data_criacao, id_organizador_principal
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      event.titulo,
      event.descricao,
      JSON.stringify(event.interesses),
      event.data_evento,
      event.horario,
      event.local,
      event.vagas_disponiveis,
      event.colaboradores_disponiveis,
      event.suporte_terceiros,
      event.suporte_detalhes || null,
      autoConfirmed ? 'Confirmado' : 'Pendente',
      autoConfirmed ? organizer.id_usuario : null,
      autoConfirmed ? createdAt : null,
      createdAt,
      event.id_organizador_principal,
    ]
  );

  const savedEvent = database.getFirstSync(
    `SELECT e.*, u.nome_completo AS nome_organizador
     FROM eventos e
     JOIN usuarios u ON u.id_usuario = e.id_organizador_principal
     WHERE e.id_evento = ?`,
    [result.lastInsertRowId]
  );

  createNotification(
    event.id_organizador_principal,
    autoConfirmed
      ? `Seu evento "${savedEvent.titulo}" foi publicado e confirmado automaticamente.`
      : `Seu evento "${savedEvent.titulo}" foi publicado e está aguardando confirmação.`
  );
  recipients.forEach((recipient) => createNotification(
    recipient.id_usuario,
    `Novo evento de ${organizer.nome_completo}: "${savedEvent.titulo}" em ${savedEvent.data_evento} às ${savedEvent.horario}.`
  ));
  if (!autoConfirmed) {
    notifyAuthorities(`Novo evento de ${organizer.nome_completo}: "${savedEvent.titulo}" aguarda confirmação.`);
  }
  return { ...savedEvent, interesses: event.interesses };
}

export function getEvents() {
  if (Platform.OS === 'web') {
    const users = getWebUsers();
    return getWebEvents()
      .map((event) => ({
        ...event,
        interesses: getStoredEventInterests(event.interesses),
        nome_organizador: users.find((user) => user.id_usuario === event.id_organizador_principal)?.nome_completo || '',
        tipo_organizador: users.find((user) => user.id_usuario === event.id_organizador_principal)?.tipo_usuario || '',
        nome_confirmador: users.find((user) => user.id_usuario === event.id_confirmador)?.nome_completo || '',
        nome_rejeitador: users.find((user) => user.id_usuario === event.id_rejeitador)?.nome_completo || '',
        total_inscritos: getWebSubscriptions().filter((subscription) => Number(subscription.id_evento) === Number(event.id_evento)).length,
      }))
      .sort((first, second) => `${first.data_evento} ${first.horario}`.localeCompare(`${second.data_evento} ${second.horario}`));
  }

  return getDatabase().getAllSync(
    `SELECT e.*, u.nome_completo AS nome_organizador, u.tipo_usuario AS tipo_organizador, c.nome_completo AS nome_confirmador, r.nome_completo AS nome_rejeitador,
            COUNT(ie.id_usuario) AS total_inscritos
     FROM eventos e
     JOIN usuarios u ON u.id_usuario = e.id_organizador_principal
     LEFT JOIN usuarios c ON c.id_usuario = e.id_confirmador
     LEFT JOIN usuarios r ON r.id_usuario = e.id_rejeitador
     LEFT JOIN inscricoes_evento ie ON ie.id_evento = e.id_evento
    GROUP BY e.id_evento, e.titulo, e.descricao, e.data_evento, e.horario, e.local, e.vagas_disponiveis, e.colaboradores_disponiveis,
             e.suporte_terceiros, e.suporte_detalhes, e.status, e.justificativa_status, e.id_confirmador,
             e.data_confirmacao, e.id_rejeitador, e.data_rejeicao, e.data_criacao, e.id_organizador_principal, e.interesses,
             u.nome_completo, u.tipo_usuario, c.nome_completo, r.nome_completo
    ORDER BY e.data_evento, e.horario`
  ).map((event) => ({ ...event, interesses: getStoredEventInterests(event.interesses) }));
}

export function getUserEventActivity(id_usuario) {
  const userId = Number(id_usuario);
  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error('Usuário inválido.');

  if (Platform.OS === 'web') {
    return {
      inscricoes: getWebSubscriptions()
        .filter((entry) => Number(entry.id_usuario) === userId)
        .map(({ id_evento, tipo_inscricao }) => ({ id_evento, tipo_inscricao })),
      lista_espera: getWebWaitlist()
        .filter((entry) => Number(entry.id_usuario) === userId)
        .map(({ id_evento, tipo_inscricao }) => ({ id_evento, tipo_inscricao })),
    };
  }

  const database = getDatabase();
  return {
    inscricoes: database.getAllSync(
      'SELECT id_evento, tipo_inscricao FROM inscricoes_evento WHERE id_usuario = ?',
      [userId]
    ),
    lista_espera: database.getAllSync(
      'SELECT id_evento, tipo_inscricao FROM lista_espera_evento WHERE id_usuario = ?',
      [userId]
    ),
  };
}

export function getEventSubscribers(id_evento) {
  const eventId = Number(id_evento);

  if (!Number.isSafeInteger(eventId) || eventId < 1) return [];

  if (Platform.OS === 'web') {
    const users = getWebUsers();
    return getWebSubscriptions()
      .filter((subscription) => Number(subscription.id_evento) === eventId)
      .map((subscription) => {
        const user = users.find((currentUser) => Number(currentUser.id_usuario) === Number(subscription.id_usuario));
        return {
          ...subscription,
          nome_completo: user?.nome_completo || 'Usuário',
          tipo_usuario: user?.tipo_usuario || '',
        };
      })
      .sort((first, second) => String(first.nome_completo).localeCompare(String(second.nome_completo)));
  }

  return getDatabase().getAllSync(
    `SELECT ie.id_usuario, ie.id_evento, ie.tipo_inscricao, ie.justificativa_contribuicao, ie.presenca_confirmada,
            u.nome_completo, u.tipo_usuario
     FROM inscricoes_evento ie
     JOIN usuarios u ON u.id_usuario = ie.id_usuario
     WHERE ie.id_evento = ?
     ORDER BY u.nome_completo COLLATE NOCASE ASC`,
    [eventId]
  );
}

export function getEventSubscriberReport(id_evento, requesterId) {
  const eventId = Number(id_evento);
  const userId = Number(requesterId);
  if (!Number.isSafeInteger(eventId) || eventId < 1) throw new Error('Evento inválido.');
  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error('Usuário não autenticado.');

  let event;
  if (Platform.OS === 'web') {
    event = getWebEvents().find((currentEvent) => Number(currentEvent.id_evento) === eventId);
  } else {
    event = getDatabase().getFirstSync(
      'SELECT id_evento, id_organizador_principal FROM eventos WHERE id_evento = ?',
      [eventId]
    );
  }

  if (!event) throw new Error('Não foi possível localizar este evento.');
  if (Number(event.id_organizador_principal) !== userId) {
    throw new Error('Somente o organizador deste evento pode exportar os inscritos.');
  }

  if (Platform.OS === 'web') {
    const users = getWebUsers();
    return getWebSubscriptions()
      .filter((subscription) => Number(subscription.id_evento) === eventId)
      .map((subscription) => {
        const user = users.find((currentUser) => Number(currentUser.id_usuario) === Number(subscription.id_usuario));
        const role = user?.tipo_usuario || '';
        return {
          nome_completo: user?.nome_completo || 'Usuário',
          tipo_usuario: role,
          tipo_inscricao: subscription.tipo_inscricao || 'Participante',
          matricula: role === 'Discente' ? user?.matricula || '' : '',
          cpf: role === 'Servidor' ? user?.cpf || '' : '',
          CNDB: '',
        };
      })
      .sort((first, second) => String(first.nome_completo).localeCompare(String(second.nome_completo)));
  }

  return getDatabase().getAllSync(
    `SELECT u.nome_completo, u.tipo_usuario, ie.tipo_inscricao,
            CASE WHEN u.tipo_usuario = 'Discente' THEN u.matricula ELSE '' END AS matricula,
            CASE WHEN u.tipo_usuario = 'Servidor' THEN s.cpf ELSE '' END AS cpf,
            '' AS CNDB
     FROM inscricoes_evento ie
     JOIN usuarios u ON u.id_usuario = ie.id_usuario
     LEFT JOIN servidores s ON s.id_usuario = u.id_usuario
     WHERE ie.id_evento = ?
     ORDER BY u.nome_completo COLLATE NOCASE ASC`,
    [eventId]
  );
}

export function getEventWaitlist(id_evento) {
  const eventId = Number(id_evento);
  if (!Number.isSafeInteger(eventId) || eventId < 1) return [];

  if (Platform.OS === 'web') {
    const users = getWebUsers();
    const entries = getWebWaitlist()
      .filter((entry) => Number(entry.id_evento) === eventId)
      .sort((first, second) => Number(first.id_espera) - Number(second.id_espera));
    const positionsByType = {};
    return entries.map((entry) => {
      positionsByType[entry.tipo_inscricao] = (positionsByType[entry.tipo_inscricao] || 0) + 1;
      const user = users.find((currentUser) => Number(currentUser.id_usuario) === Number(entry.id_usuario));
      return {
        ...entry,
        posicao: positionsByType[entry.tipo_inscricao],
        nome_completo: user?.nome_completo || 'Usuário',
        tipo_usuario: user?.tipo_usuario || '',
      };
    });
  }

  const entries = getDatabase().getAllSync(
    `SELECT le.id_espera, le.id_usuario, le.id_evento, le.tipo_inscricao, le.data_entrada,
            u.nome_completo, u.tipo_usuario
     FROM lista_espera_evento le
     JOIN usuarios u ON u.id_usuario = le.id_usuario
     WHERE le.id_evento = ?
     ORDER BY le.id_espera ASC`,
    [eventId]
  );
  const positionsByType = {};
  return entries.map((entry) => {
    positionsByType[entry.tipo_inscricao] = (positionsByType[entry.tipo_inscricao] || 0) + 1;
    return { ...entry, posicao: positionsByType[entry.tipo_inscricao] };
  });
}

export function getEventById(id_evento) {
  const eventId = Number(id_evento);

  if (!Number.isSafeInteger(eventId) || eventId < 1) return null;

  if (Platform.OS === 'web') {
    const users = getWebUsers();
    const event = getWebEvents().find((item) => Number(item.id_evento) === eventId);
    if (!event) return null;

    const organizer = users.find((user) => Number(user.id_usuario) === Number(event.id_organizador_principal));
    const confirmer = users.find((user) => Number(user.id_usuario) === Number(event.id_confirmador));
    const rejecter = users.find((user) => Number(user.id_usuario) === Number(event.id_rejeitador));
    return {
      ...event,
      interesses: getStoredEventInterests(event.interesses),
      nome_organizador: organizer?.nome_completo || '',
      tipo_organizador: organizer?.tipo_usuario || '',
      nome_confirmador: confirmer?.nome_completo || '',
      nome_rejeitador: rejecter?.nome_completo || '',
      total_inscritos: getWebSubscriptions().filter((subscription) => Number(subscription.id_evento) === eventId).length,
      inscricoes: getEventSubscribers(eventId),
      lista_espera: getEventWaitlist(eventId),
    };
  }

  const event = getDatabase().getFirstSync(
    `SELECT e.*, u.nome_completo AS nome_organizador, u.tipo_usuario AS tipo_organizador,
            c.nome_completo AS nome_confirmador, r.nome_completo AS nome_rejeitador
     FROM eventos e
     JOIN usuarios u ON u.id_usuario = e.id_organizador_principal
     LEFT JOIN usuarios c ON c.id_usuario = e.id_confirmador
     LEFT JOIN usuarios r ON r.id_usuario = e.id_rejeitador
     WHERE e.id_evento = ?`,
    [eventId]
  );

  if (!event) return null;

  return {
    ...event,
    interesses: getStoredEventInterests(event.interesses),
    total_inscritos: Number(
      getDatabase().getFirstSync('SELECT COUNT(*) AS total_inscritos FROM inscricoes_evento WHERE id_evento = ?', [eventId])?.total_inscritos || 0
    ),
    inscricoes: getEventSubscribers(eventId),
    lista_espera: getEventWaitlist(eventId),
  };
}

export function subscribeToEvent(payload = {}) {
  const eventId = Number(payload.id_evento);
  const userId = Number(payload.id_usuario);
  const tipoInscricao = String(payload.tipo_inscricao || 'Participante').trim();
  const justificativaContribuicao = String(payload.justificativa_contribuicao || '').trim();

  if (!Number.isSafeInteger(eventId) || eventId < 1) {
    throw new Error('Evento inválido.');
  }

  if (!Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Usuário inválido.');
  }

  if (!['Participante', 'Colaborador'].includes(tipoInscricao)) {
    throw new Error('Selecione um tipo de inscrição válido.');
  }

  if (Platform.OS === 'web') {
    const users = getWebUsers();
    const user = users.find((item) => Number(item.id_usuario) === userId);
    if (!user) throw new Error('Usuário não encontrado.');

    const events = getWebEvents();
    const event = events.find((item) => Number(item.id_evento) === eventId);
    if (!event) throw new Error('Evento não encontrado.');
    if (event.status !== 'Confirmado') throw new Error('Somente eventos confirmados aceitam inscrições.');
    if (Number(event.id_organizador_principal) === userId) {
      throw new Error('O organizador não pode se inscrever no próprio evento.');
    }

    const subscriptions = getWebSubscriptions().filter((subscription) => Number(subscription.id_evento) === eventId);
    if (subscriptions.some((subscription) => Number(subscription.id_usuario) === userId)) {
      throw new Error('Você já está inscrito neste evento.');
    }
    if (getWebWaitlist().some((entry) => Number(entry.id_evento) === eventId && Number(entry.id_usuario) === userId)) {
      throw new Error('Você já está na lista de espera deste evento.');
    }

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

    const subscription = {
      id_usuario: userId,
      id_evento: eventId,
      tipo_inscricao: tipoInscricao,
      justificativa_contribuicao: justificativaContribuicao || null,
      presenca_confirmada: 0,
    };

    const nextSubscriptions = [subscription, ...getWebSubscriptions()];
    saveWebSubscriptions(nextSubscriptions);

    const updatedEvent = {
      ...event,
      vagas_disponiveis: tipoInscricao === 'Colaborador' ? remainingSpots : Math.max(0, remainingSpots - 1),
      colaboradores_disponiveis: tipoInscricao === 'Colaborador'
        ? Math.max(0, remainingCollaborators - 1)
        : remainingCollaborators,
    };
    const nextEvents = events.map((item) => (Number(item.id_evento) === eventId ? updatedEvent : item));
    window.localStorage.setItem(WEB_EVENTS_KEY, JSON.stringify(nextEvents));

    createNotification(
      userId,
      `Sua inscrição no evento "${event.titulo}" foi registrada com sucesso.`
    );

    return getEventById(eventId);
  }

  const database = getDatabase();
  const user = database.getFirstSync('SELECT id_usuario, tipo_usuario FROM usuarios WHERE id_usuario = ?', [userId]);
  if (!user) throw new Error('Usuário não encontrado.');

  const event = database.getFirstSync('SELECT * FROM eventos WHERE id_evento = ?', [eventId]);
  if (!event) throw new Error('Evento não encontrado.');
  if (event.status !== 'Confirmado') throw new Error('Somente eventos confirmados aceitam inscrições.');
  if (Number(event.id_organizador_principal) === userId) {
    throw new Error('O organizador não pode se inscrever no próprio evento.');
  }

  const alreadyRegistered = database.getFirstSync(
    'SELECT id_usuario FROM inscricoes_evento WHERE id_usuario = ? AND id_evento = ?',
    [userId, eventId]
  );
  if (alreadyRegistered) throw new Error('Você já está inscrito neste evento.');
  const alreadyWaiting = database.getFirstSync(
    'SELECT id_espera FROM lista_espera_evento WHERE id_usuario = ? AND id_evento = ?',
    [userId, eventId]
  );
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

  database.runSync(
    `INSERT INTO inscricoes_evento (id_usuario, id_evento, tipo_inscricao, justificativa_contribuicao)
     VALUES (?, ?, ?, ?)`,
    [userId, eventId, tipoInscricao, justificativaContribuicao || null]
  );

  database.runSync(
    `UPDATE eventos SET vagas_disponiveis = CASE WHEN ? = 'Participante' AND vagas_disponiveis > 0 THEN vagas_disponiveis - 1 ELSE vagas_disponiveis END,
      colaboradores_disponiveis = CASE WHEN ? = 'Colaborador' AND colaboradores_disponiveis > 0 THEN colaboradores_disponiveis - 1 ELSE colaboradores_disponiveis END
      WHERE id_evento = ?`,
    [tipoInscricao, tipoInscricao, eventId]
  );

  createNotification(userId, `Sua inscrição no evento "${event.titulo}" foi registrada com sucesso.`);

  return getEventById(eventId);
}

export function joinEventWaitlist(payload = {}) {
  const eventId = Number(payload.id_evento);
  const userId = Number(payload.id_usuario);
  const tipoInscricao = String(payload.tipo_inscricao || 'Participante').trim();
  const justificativaContribuicao = String(payload.justificativa_contribuicao || '').trim();

  if (!Number.isSafeInteger(eventId) || eventId < 1) throw new Error('Evento inválido.');
  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error('Usuário inválido.');
  if (!['Participante', 'Colaborador'].includes(tipoInscricao)) {
    throw new Error('Selecione um tipo de inscrição válido.');
  }

  if (Platform.OS === 'web') {
    const user = getWebUsers().find((item) => Number(item.id_usuario) === userId);
    if (!user) throw new Error('Usuário não encontrado.');

    const events = getWebEvents();
    const event = events.find((item) => Number(item.id_evento) === eventId);
    if (!event) throw new Error('Evento não encontrado.');
    if (event.status !== 'Confirmado') throw new Error('Somente eventos confirmados aceitam inscrições.');
    if (Number(event.id_organizador_principal) === userId) {
      throw new Error('O organizador não pode entrar na lista de espera do próprio evento.');
    }

    if (getWebSubscriptions().some((item) => Number(item.id_evento) === eventId && Number(item.id_usuario) === userId)) {
      throw new Error('Você já está inscrito neste evento.');
    }

    const waitlist = getWebWaitlist();
    if (waitlist.some((item) => Number(item.id_evento) === eventId && Number(item.id_usuario) === userId)) {
      throw new Error('Você já está na lista de espera deste evento.');
    }

    if (tipoInscricao === 'Colaborador' && Number(event.suporte_terceiros) !== 1) {
      throw new Error('Este evento não aceita inscrições de colaboradores.');
    }

    const isFull = tipoInscricao === 'Colaborador'
      ? Number(event.colaboradores_disponiveis || 0) < 1
      : Number(event.vagas_disponiveis || 0) < 1;
    if (!isFull) throw new Error('Ainda há vagas disponíveis. Faça sua inscrição normalmente.');

    const nextId = waitlist.reduce((maxId, entry) => Math.max(maxId, Number(entry.id_espera) || 0), 0) + 1;
    const entry = {
      id_espera: nextId,
      id_usuario: userId,
      id_evento: eventId,
      tipo_inscricao: tipoInscricao,
      justificativa_contribuicao: justificativaContribuicao || null,
      data_entrada: new Date().toISOString(),
    };
    saveWebWaitlist([...waitlist, entry]);
    createNotification(
      userId,
      `Você entrou na lista de espera de "${event.titulo}". Consulte os detalhes do evento para acompanhar sua posição.`
    );
    return getEventById(eventId);
  }

  const database = getDatabase();
  const user = database.getFirstSync('SELECT id_usuario FROM usuarios WHERE id_usuario = ?', [userId]);
  if (!user) throw new Error('Usuário não encontrado.');

  const event = database.getFirstSync('SELECT * FROM eventos WHERE id_evento = ?', [eventId]);
  if (!event) throw new Error('Evento não encontrado.');
  if (event.status !== 'Confirmado') throw new Error('Somente eventos confirmados aceitam inscrições.');
  if (Number(event.id_organizador_principal) === userId) {
    throw new Error('O organizador não pode entrar na lista de espera do próprio evento.');
  }

  if (database.getFirstSync(
    'SELECT id_usuario FROM inscricoes_evento WHERE id_usuario = ? AND id_evento = ?',
    [userId, eventId]
  )) throw new Error('Você já está inscrito neste evento.');

  if (database.getFirstSync(
    'SELECT id_espera FROM lista_espera_evento WHERE id_usuario = ? AND id_evento = ?',
    [userId, eventId]
  )) throw new Error('Você já está na lista de espera deste evento.');

  if (tipoInscricao === 'Colaborador' && Number(event.suporte_terceiros) !== 1) {
    throw new Error('Este evento não aceita inscrições de colaboradores.');
  }

  const remainingSpots = tipoInscricao === 'Colaborador'
    ? Number(event.colaboradores_disponiveis || 0)
    : Number(event.vagas_disponiveis || 0);
  if (remainingSpots > 0) throw new Error('Ainda há vagas disponíveis. Faça sua inscrição normalmente.');

  database.runSync(
    `INSERT INTO lista_espera_evento (id_usuario, id_evento, tipo_inscricao, justificativa_contribuicao)
     VALUES (?, ?, ?, ?)`,
    [userId, eventId, tipoInscricao, justificativaContribuicao || null]
  );
  createNotification(
    userId,
    `Você entrou na lista de espera de "${event.titulo}". Consulte os detalhes do evento para acompanhar sua posição.`
  );
  return getEventById(eventId);
}

export function leaveEventWaitlist(payload = {}) {
  const eventId = Number(payload.id_evento);
  const userId = Number(payload.id_usuario);
  if (!Number.isSafeInteger(eventId) || eventId < 1 || !Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Evento ou usuário inválido.');
  }

  if (Platform.OS === 'web') {
    const waitlist = getWebWaitlist();
    const entry = waitlist.find((item) => Number(item.id_evento) === eventId && Number(item.id_usuario) === userId);
    if (!entry) throw new Error('Você não está na lista de espera deste evento.');
    saveWebWaitlist(waitlist.filter((item) => item !== entry));
    return getEventById(eventId);
  }

  const database = getDatabase();
  const result = database.runSync(
    'DELETE FROM lista_espera_evento WHERE id_usuario = ? AND id_evento = ?',
    [userId, eventId]
  );
  if (!result.changes) throw new Error('Você não está na lista de espera deste evento.');
  return getEventById(eventId);
}

export function cancelEventRegistration(payload = {}) {
  const eventId = Number(payload.id_evento);
  const userId = Number(payload.id_usuario);
  if (!Number.isSafeInteger(eventId) || eventId < 1 || !Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Evento ou usuário inválido.');
  }

  if (Platform.OS === 'web') {
    const event = getWebEvents().find((item) => Number(item.id_evento) === eventId);
    if (!event) throw new Error('Evento não encontrado.');

    const subscriptions = getWebSubscriptions();
    const subscription = subscriptions.find(
      (item) => Number(item.id_evento) === eventId && Number(item.id_usuario) === userId
    );
    if (!subscription) throw new Error('Você não está inscrito neste evento.');

    saveWebSubscriptions(subscriptions.filter((item) => item !== subscription));
    const events = getWebEvents();
    const nextWaiter = event.status === 'Confirmado' ? getWebWaitlist()
      .filter((item) => Number(item.id_evento) === eventId && item.tipo_inscricao === subscription.tipo_inscricao)
      .sort((first, second) => Number(first.id_espera) - Number(second.id_espera))[0] : null;

    if (nextWaiter) {
      saveWebWaitlist(getWebWaitlist().filter((item) => item !== nextWaiter));
      saveWebSubscriptions([{
        id_usuario: Number(nextWaiter.id_usuario),
        id_evento: eventId,
        tipo_inscricao: nextWaiter.tipo_inscricao,
        justificativa_contribuicao: nextWaiter.justificativa_contribuicao || null,
        presenca_confirmada: 0,
      }, ...getWebSubscriptions()]);
      createNotification(
        nextWaiter.id_usuario,
        `Uma vaga foi liberada em "${event.titulo}" e sua inscrição foi confirmada.`
      );
    } else {
      const updatedEvent = {
        ...event,
        vagas_disponiveis: subscription.tipo_inscricao === 'Participante'
          ? Number(event.vagas_disponiveis || 0) + 1
          : Number(event.vagas_disponiveis || 0),
        colaboradores_disponiveis: subscription.tipo_inscricao === 'Colaborador'
          ? Number(event.colaboradores_disponiveis || 0) + 1
          : Number(event.colaboradores_disponiveis || 0),
      };
      window.localStorage.setItem(WEB_EVENTS_KEY, JSON.stringify(
        events.map((item) => Number(item.id_evento) === eventId ? updatedEvent : item)
      ));
    }

    const notificationErrors = [];
    try {
      createNotification(userId, `Sua inscrição no evento "${event.titulo}" foi cancelada.`);
    } catch (error) {
      notificationErrors.push(error.message || String(error));
    }

    const updatedEvent = getEventById(eventId);
    return notificationErrors.length
      ? { ...updatedEvent, notificationError: notificationErrors.join('; ') }
      : updatedEvent;
  }

  const database = getDatabase();
  const subscription = database.getFirstSync(
    'SELECT tipo_inscricao FROM inscricoes_evento WHERE id_usuario = ? AND id_evento = ?',
    [userId, eventId]
  );
  if (!subscription) throw new Error('Você não está inscrito neste evento.');

  const event = database.getFirstSync('SELECT * FROM eventos WHERE id_evento = ?', [eventId]);
  if (!event) throw new Error('Evento não encontrado.');

  let promotedUserId = null;
  database.withTransactionSync(() => {
    database.runSync(
      'DELETE FROM inscricoes_evento WHERE id_usuario = ? AND id_evento = ?',
      [userId, eventId]
    );
    const nextWaiter = event.status === 'Confirmado'
      ? database.getFirstSync(
        `SELECT id_espera, id_usuario, tipo_inscricao, justificativa_contribuicao
         FROM lista_espera_evento
         WHERE id_evento = ? AND tipo_inscricao = ?
         ORDER BY id_espera ASC LIMIT 1`,
        [eventId, subscription.tipo_inscricao]
      )
      : null;

    if (nextWaiter) {
      database.runSync(
        `INSERT INTO inscricoes_evento (id_usuario, id_evento, tipo_inscricao, justificativa_contribuicao)
         VALUES (?, ?, ?, ?)`,
        [nextWaiter.id_usuario, eventId, nextWaiter.tipo_inscricao, nextWaiter.justificativa_contribuicao]
      );
      database.runSync('DELETE FROM lista_espera_evento WHERE id_espera = ?', [nextWaiter.id_espera]);
      promotedUserId = Number(nextWaiter.id_usuario);
    } else if (subscription.tipo_inscricao === 'Colaborador') {
      database.runSync(
        'UPDATE eventos SET colaboradores_disponiveis = colaboradores_disponiveis + 1 WHERE id_evento = ?',
        [eventId]
      );
    } else {
      database.runSync(
        'UPDATE eventos SET vagas_disponiveis = vagas_disponiveis + 1 WHERE id_evento = ?',
        [eventId]
      );
    }
  });

  const notificationErrors = [];
  if (promotedUserId) {
    try {
      createNotification(
        promotedUserId,
        `Uma vaga foi liberada em "${event.titulo}" e sua inscrição foi confirmada.`
      );
    } catch (error) {
      notificationErrors.push(error.message || String(error));
    }
  }
  try {
    createNotification(userId, `Sua inscrição no evento "${event.titulo}" foi cancelada.`);
  } catch (error) {
    notificationErrors.push(error.message || String(error));
  }

  const updatedEvent = getEventById(eventId);
  return notificationErrors.length
    ? { ...updatedEvent, notificationError: notificationErrors.join('; ') }
    : updatedEvent;
}

export function rejectEvent(id_evento, id_usuario, justification) {
  const eventId = Number(id_evento);
  const userId = Number(id_usuario);
  const reason = String(justification || '').trim();

  if (!Number.isSafeInteger(eventId) || eventId < 1 || !Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Evento ou usuário inválido.');
  }
  if (!reason) throw new Error('Informe uma justificativa para recusar o evento.');

  if (Platform.OS === 'web') {
    const users = getWebUsers();
    const rejecter = users.find((user) => Number(user.id_usuario) === userId);
    if (!rejecter || !['Docente', 'Servidor'].includes(rejecter.tipo_usuario)) {
      throw new Error('Somente docentes e servidores podem recusar eventos.');
    }

    const events = getWebEvents();
    const eventIndex = events.findIndex((event) => Number(event.id_evento) === eventId);
    const event = events[eventIndex];
    if (!event) throw new Error('Evento não encontrado.');
    const organizer = users.find((user) => Number(user.id_usuario) === Number(event.id_organizador_principal));
    if (organizer?.tipo_usuario !== 'Discente') {
      throw new Error('Eventos criados por autoridades não precisam de confirmação.');
    }
    if (!['Pendente', 'Adiado'].includes(event.status)) throw new Error('Somente eventos pendentes ou adiados podem ser recusados.');

    const rejectedAt = new Date().toISOString();
    const updatedEvent = {
      ...event,
      status: 'Recusado',
      justificativa_status: reason,
      id_rejeitador: userId,
      nome_rejeitador: rejecter.nome_completo,
      data_rejeicao: rejectedAt,
    };
    events[eventIndex] = updatedEvent;
    window.localStorage.setItem(WEB_EVENTS_KEY, JSON.stringify(events));
    createNotification(
      event.id_organizador_principal,
      `A criação do evento "${event.titulo}" foi recusada por ${rejecter.nome_completo}. Motivo: ${reason}`
    );
    createNotification(userId, `Você recusou a criação do evento "${event.titulo}".`);
    return updatedEvent;
  }

  const database = getDatabase();
  const rejecter = database.getFirstSync(
    `SELECT id_usuario, nome_completo
     FROM usuarios
     WHERE id_usuario = ? AND tipo_usuario IN ('Docente', 'Servidor')`,
    [userId]
  );
  if (!rejecter) throw new Error('Somente docentes e servidores podem recusar eventos.');

  const event = database.getFirstSync(
    `SELECT e.*, u.tipo_usuario AS tipo_organizador
     FROM eventos e
     JOIN usuarios u ON u.id_usuario = e.id_organizador_principal
     WHERE e.id_evento = ? AND e.status IN ('Pendente', 'Adiado')`,
    [eventId]
  );
  if (!event) throw new Error('Evento não encontrado ou já analisado.');
  if (event.tipo_organizador !== 'Discente') {
    throw new Error('Eventos criados por autoridades não precisam de confirmação.');
  }

  const rejectedAt = new Date().toISOString();
  database.runSync(
    `UPDATE eventos
     SET status = 'Cancelado', justificativa_status = ?, id_rejeitador = ?, data_rejeicao = ?
    WHERE id_evento = ? AND status IN ('Pendente', 'Adiado')`,
    [reason, userId, rejectedAt, eventId]
  );
  createNotification(
    event.id_organizador_principal,
    `A criação do evento "${event.titulo}" foi recusada por ${rejecter.nome_completo}. Motivo: ${reason}`
  );
  createNotification(userId, `Você recusou a criação do evento "${event.titulo}".`);

  return database.getFirstSync(
    `SELECT e.*, u.nome_completo AS nome_organizador, r.nome_completo AS nome_rejeitador
     FROM eventos e
     JOIN usuarios u ON u.id_usuario = e.id_organizador_principal
     LEFT JOIN usuarios r ON r.id_usuario = e.id_rejeitador
     WHERE e.id_evento = ?`,
    [eventId]
  );
}

export function confirmEvent(id_evento, id_usuario) {
  const eventId = Number(id_evento);
  const userId = Number(id_usuario);

  if (!Number.isSafeInteger(eventId) || eventId < 1 || !Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Evento ou usuário inválido.');
  }

  if (Platform.OS === 'web') {
    const users = getWebUsers();
    const confirmer = users.find((user) => Number(user.id_usuario) === userId);
    if (!confirmer || !['Docente', 'Servidor'].includes(confirmer.tipo_usuario)) {
      throw new Error('Somente docentes e servidores podem confirmar eventos.');
    }

    const events = getWebEvents();
    const eventIndex = events.findIndex((event) => Number(event.id_evento) === eventId);
    const event = events[eventIndex];
    if (!event) throw new Error('Evento não encontrado.');
    const organizer = users.find((user) => Number(user.id_usuario) === Number(event.id_organizador_principal));
    if (organizer?.tipo_usuario !== 'Discente') {
      throw new Error('Eventos criados por autoridades não precisam de confirmação.');
    }
    if (!['Pendente', 'Adiado'].includes(event.status)) throw new Error('Somente eventos pendentes ou adiados podem ser confirmados.');

    const confirmedAt = new Date().toISOString();
    const updatedEvent = {
      ...event,
      status: 'Confirmado',
      id_confirmador: userId,
      nome_confirmador: confirmer.nome_completo,
      data_confirmacao: confirmedAt,
      id_rejeitador: null,
      data_rejeicao: null,
    };
    events[eventIndex] = updatedEvent;
    window.localStorage.setItem(WEB_EVENTS_KEY, JSON.stringify(events));
    createNotification(
      event.id_organizador_principal,
      `Seu evento "${event.titulo}" foi confirmado por ${confirmer.nome_completo}.`
    );
    createNotification(userId, `Você confirmou o evento "${event.titulo}".`);
    return updatedEvent;
  }

  const database = getDatabase();
  const confirmer = database.getFirstSync(
    `SELECT id_usuario, nome_completo, tipo_usuario
     FROM usuarios
     WHERE id_usuario = ? AND tipo_usuario IN ('Docente', 'Servidor')`,
    [userId]
  );
  if (!confirmer) throw new Error('Somente docentes e servidores podem confirmar eventos.');

  const event = database.getFirstSync(
    `SELECT e.*, u.tipo_usuario AS tipo_organizador
     FROM eventos e
     JOIN usuarios u ON u.id_usuario = e.id_organizador_principal
     WHERE e.id_evento = ? AND e.status IN ('Pendente', 'Adiado')`,
    [eventId]
  );
  if (!event) throw new Error('Evento não encontrado ou já confirmado.');
  if (event.tipo_organizador !== 'Discente') {
    throw new Error('Eventos criados por autoridades não precisam de confirmação.');
  }

  const confirmedAt = new Date().toISOString();
  database.runSync(
    `UPDATE eventos
    SET status = 'Confirmado', id_confirmador = ?, data_confirmacao = ?, id_rejeitador = NULL, data_rejeicao = NULL
    WHERE id_evento = ? AND status IN ('Pendente', 'Adiado')`,
    [userId, confirmedAt, eventId]
  );
  createNotification(
    event.id_organizador_principal,
    `Seu evento "${event.titulo}" foi confirmado por ${confirmer.nome_completo}.`
  );
  createNotification(userId, `Você confirmou o evento "${event.titulo}".`);

  return database.getFirstSync(
    `SELECT e.*, u.nome_completo AS nome_organizador, u.tipo_usuario AS tipo_organizador, c.nome_completo AS nome_confirmador
     FROM eventos e
     JOIN usuarios u ON u.id_usuario = e.id_organizador_principal
     LEFT JOIN usuarios c ON c.id_usuario = e.id_confirmador
     WHERE e.id_evento = ?`,
    [eventId]
  );
}

export function updateEventStatus(id_evento, id_usuario, action, payload = {}) {
  const eventId = Number(id_evento);
  const userId = Number(id_usuario);
  const normalizedAction = String(action || '').trim();
  const justification = String(payload.justification || '').trim();

  if (!Number.isSafeInteger(eventId) || eventId < 1 || !Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Evento ou usuário inválido.');
  }

  if (!['cancel', 'reschedule'].includes(normalizedAction)) {
    throw new Error('Ação de evento inválida.');
  }

  const status = normalizedAction === 'cancel' ? 'Cancelado' : 'Adiado';
  const date = String(payload.date || '').trim();
  const time = String(payload.time || '').trim();

  if (normalizedAction === 'reschedule' && (!date || !time)) {
    throw new Error('Informe a nova data e o novo horário do evento.');
  }

  if (Platform.OS === 'web') {
    const users = getWebUsers();
    const events = getWebEvents();
    const eventIndex = events.findIndex((event) => Number(event.id_evento) === eventId);
    const event = events[eventIndex];

    if (!event) throw new Error('Evento não encontrado.');
    if (Number(event.id_organizador_principal) !== userId) {
      throw new Error('Somente o organizador pode alterar este evento.');
    }
    const organizer = users.find((user) => Number(user.id_usuario) === Number(event.id_organizador_principal));

    const updatedEvent = {
      ...event,
      status,
      justificativa_status: justification,
      ...(normalizedAction === 'reschedule' ? { data_evento: date, horario: time } : {}),
    };
    events[eventIndex] = updatedEvent;
    window.localStorage.setItem(WEB_EVENTS_KEY, JSON.stringify(events));
    createNotification(
      userId,
      normalizedAction === 'cancel'
        ? `O evento "${event.titulo}" foi cancelado.`
        : `O evento "${event.titulo}" foi remarcado para ${date} às ${time}.`
    );
    if (organizer?.tipo_usuario === 'Discente') {
      notifyAuthorities(
        normalizedAction === 'cancel'
          ? `O evento "${event.titulo}" foi cancelado pelo organizador.`
          : `O evento "${event.titulo}" foi adiado e aguarda nova confirmação.`
      );
    }
    return updatedEvent;
  }

  const database = getDatabase();
  const event = database.getFirstSync(
    `SELECT e.*, u.nome_completo AS nome_organizador, u.tipo_usuario AS tipo_organizador
     FROM eventos e
     JOIN usuarios u ON u.id_usuario = e.id_organizador_principal
     WHERE e.id_evento = ? AND e.id_organizador_principal = ?`,
    [eventId, userId]
  );
  if (!event) throw new Error('Evento não encontrado ou você não é o organizador.');

  database.runSync(
    `UPDATE eventos
     SET status = ?, justificativa_status = ?, data_evento = COALESCE(?, data_evento), horario = COALESCE(?, horario)
     WHERE id_evento = ? AND id_organizador_principal = ?`,
    [status, justification || null, normalizedAction === 'reschedule' ? date : null, normalizedAction === 'reschedule' ? time : null, eventId, userId]
  );
  createNotification(
    userId,
    normalizedAction === 'cancel'
      ? `O evento "${event.titulo}" foi cancelado.`
      : `O evento "${event.titulo}" foi remarcado para ${date} às ${time}.`
  );
  if (event.tipo_organizador === 'Discente') {
    notifyAuthorities(
      normalizedAction === 'cancel'
        ? `O evento "${event.titulo}" foi cancelado pelo organizador.`
        : `O evento "${event.titulo}" foi adiado e aguarda nova confirmação.`
    );
  }

  return database.getFirstSync(
    `SELECT e.*, u.nome_completo AS nome_organizador
     FROM eventos e
     JOIN usuarios u ON u.id_usuario = e.id_organizador_principal
     WHERE e.id_evento = ?`,
    [eventId]
  );
}

export function normalizeRegistrationPayload(payload) {
  return {
    nome_completo: String(payload.nome_completo || '').trim(),
    email_institucional: String(payload.email_institucional || '').trim().toLowerCase(),
    matricula: String(payload.matricula || '').trim(),
    senha: String(payload.senha || '').trim(),
    tipo_usuario: String(payload.tipo_usuario || 'Discente').trim(),
    curso: String(payload.curso || '').trim(),
    CNDB: String(payload.CNDB || '').trim(),
    cpf: String(payload.cpf || '').trim(),
    expo_push_token: String(payload.expo_push_token || '').trim(),
  };
}

export function validateRegistrationPayload(payload) {
  const normalized = normalizeRegistrationPayload(payload);

  if (!['Discente', 'Docente', 'Servidor'].includes(normalized.tipo_usuario)) {
    throw new Error('Selecione um tipo de usuário válido.');
  }

  const specificField = normalized.tipo_usuario === 'Discente'
    ? normalized.curso
    : normalized.tipo_usuario === 'Docente'
      ? normalized.CNDB
      : normalized.cpf;

  const requiresMatricula = normalized.tipo_usuario === 'Discente';

  if (!normalized.nome_completo || !normalized.email_institucional || (requiresMatricula && !normalized.matricula) || !normalized.senha || !specificField) {
    throw new Error('Preencha todos os campos do cadastro.');
  }

  if (!normalized.email_institucional.includes('@')) {
    throw new Error('Informe um e-mail institucional válido.');
  }

  if (normalized.senha.length < 6) {
    throw new Error('A senha deve ter pelo menos 6 caracteres.');
  }

  return normalized;
}

function getSpecificUserData(data) {
  if (data.tipo_usuario === 'Discente') return { curso: data.curso };
  if (data.tipo_usuario === 'Docente') return { CNDB: data.CNDB };
  return { cpf: data.cpf };
}

export function registerUser(payload) {
  const data = validateRegistrationPayload(payload);
  const specificData = getSpecificUserData(data);

  if (Platform.OS === 'web') {
    const users = getWebUsers();

    if (users.some((user) => user.email_institucional === data.email_institucional)) {
      throw new Error('E-mail institucional já cadastrado.');
    }

    if (data.matricula && users.some((user) => user.matricula === data.matricula)) {
      throw new Error('Matrícula já cadastrada.');
    }

    const usuario = {
      id_usuario: users.length + 1,
      nome_completo: data.nome_completo,
      email_institucional: data.email_institucional,
      matricula: data.matricula || null,
      senha: data.senha,
      tipo_usuario: data.tipo_usuario,
      expo_push_token: data.expo_push_token || null,
      ...specificData,
    };

    saveWebUsers([...users, usuario]);
    return usuario;
  }

  const database = getDatabase();

  const existsEmail = database.getFirstSync(
    'SELECT id_usuario FROM usuarios WHERE email_institucional = ?',
    [data.email_institucional]
  );

  if (existsEmail) {
    throw new Error('E-mail institucional já cadastrado.');
  }

  if (data.matricula) {
    const existsMatricula = database.getFirstSync(
      'SELECT id_usuario FROM usuarios WHERE matricula = ?',
      [data.matricula]
    );

    if (existsMatricula) {
      throw new Error('Matrícula já cadastrada.');
    }
  }

  database.runSync(
    `INSERT INTO usuarios (nome_completo, email_institucional, matricula, senha, tipo_usuario, expo_push_token)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [data.nome_completo, data.email_institucional, data.matricula || null, data.senha, data.tipo_usuario, data.expo_push_token || null]
  );

  const usuario = database.getFirstSync(
    'SELECT id_usuario FROM usuarios WHERE email_institucional = ?',
    [data.email_institucional]
  );

  const table = data.tipo_usuario === 'Discente' ? 'discentes' : data.tipo_usuario === 'Docente' ? 'docentes' : 'servidores';
  const column = data.tipo_usuario === 'Discente' ? 'curso' : data.tipo_usuario === 'Docente' ? 'CNDB' : 'cpf';
  database.runSync(`INSERT INTO ${table} (id_usuario, ${column}) VALUES (?, ?)`, [usuario.id_usuario, specificData[column]]);

  return database.getFirstSync(
    'SELECT id_usuario, nome_completo, email_institucional, matricula, tipo_usuario FROM usuarios WHERE id_usuario = ?',
    [usuario.id_usuario]
  );
}

export function registerDiscente(payload) {
  return registerUser({ ...payload, tipo_usuario: 'Discente' });
}

export function registerDocente(payload) {
  return registerUser({ ...payload, tipo_usuario: 'Docente' });
}

export function registerServidor(payload) {
  return registerUser({ ...payload, tipo_usuario: 'Servidor' });
}

export function loginDiscente(email_institucional, senha) {
  const usuario = loginUser(email_institucional, senha);

  if (usuario.tipo_usuario !== 'Discente') {
    throw new Error('O usuário encontrado não é um discente válido.');
  }

  return usuario;
}

export function loginUser(email_institucional, senha) {
  const email = String(email_institucional || '').trim().toLowerCase();
  const password = String(senha || '').trim();

  if (!email || !password) {
    throw new Error('Informe o e-mail institucional e a senha.');
  }

  if (Platform.OS === 'web') {
    const usuario = getWebUsers().find(
      (item) => item.email_institucional === email && item.senha === password
    );

    if (!usuario) {
      throw new Error('Conta não encontrada ou senha incorreta.');
    }

    return { ...usuario, interesses: getWebInterests(usuario.id_usuario) };
  }

  const database = getDatabase();
  const usuario = database.getFirstSync(
    `SELECT u.*
     FROM usuarios u
     WHERE u.email_institucional = ? AND u.senha = ?`,
    [email, password]
  );

  if (!usuario) {
    throw new Error('Conta não encontrada ou senha incorreta.');
  }

  const specificTable = usuario.tipo_usuario === 'Discente'
    ? 'discentes'
    : usuario.tipo_usuario === 'Docente'
      ? 'docentes'
      : 'servidores';
  const specificColumn = usuario.tipo_usuario === 'Discente'
    ? 'curso'
    : usuario.tipo_usuario === 'Docente'
      ? 'CNDB'
      : 'cpf';
  const specificData = database.getFirstSync(
    `SELECT ${specificColumn} FROM ${specificTable} WHERE id_usuario = ?`,
    [usuario.id_usuario]
  );

  if (!specificData) {
    throw new Error('Os dados específicos do usuário não foram encontrados.');
  }

  return {
    id_usuario: usuario.id_usuario,
    nome_completo: usuario.nome_completo,
    email_institucional: usuario.email_institucional,
    matricula: usuario.matricula,
    tipo_usuario: usuario.tipo_usuario,
    [specificColumn]: specificData[specificColumn],
    interesses: getUserInterests(usuario.id_usuario),
  };
}

function getWebInterests(id_usuario) {
  const interests = JSON.parse(window.localStorage.getItem(WEB_INTERESTS_KEY) || '{}');
  return interests[String(id_usuario)] || [];
}

export function getUserInterests(id_usuario) {
  if (Platform.OS === 'web') return getWebInterests(id_usuario);

  return getDatabase()
    .getAllSync('SELECT interesse FROM usuario_interesses WHERE id_usuario = ? ORDER BY interesse', [id_usuario])
    .map((row) => row.interesse);
}

export function updateUserInterests(id_usuario, interests) {
  const normalized = [...new Set((interests || []).map((interest) => String(interest).trim()).filter(Boolean))].slice(0, 8);

  if (Platform.OS === 'web') {
    const stored = JSON.parse(window.localStorage.getItem(WEB_INTERESTS_KEY) || '{}');
    stored[String(id_usuario)] = normalized;
    window.localStorage.setItem(WEB_INTERESTS_KEY, JSON.stringify(stored));
    return normalized;
  }

  const database = getDatabase();
  database.withTransactionSync(() => {
    database.runSync('DELETE FROM usuario_interesses WHERE id_usuario = ?', [id_usuario]);
    normalized.forEach((interest) => {
      database.runSync(
        'INSERT INTO usuario_interesses (id_usuario, interesse) VALUES (?, ?)',
        [id_usuario, interest]
      );
    });
  });

  return normalized;
}

export function getDiscenteById(id_usuario) {
  return getDatabase().getFirstSync(
    `SELECT u.id_usuario, u.nome_completo, u.email_institucional, u.matricula, u.tipo_usuario, d.curso
     FROM usuarios u
     JOIN discentes d ON d.id_usuario = u.id_usuario
     WHERE u.id_usuario = ?`,
    [id_usuario]
  );
}

export function getUserById(id_usuario) {
  if (Platform.OS === 'web') {
    const user = getWebUsers().find((item) => item.id_usuario === Number(id_usuario));
    return user ? { ...user, interesses: getWebInterests(user.id_usuario) } : null;
  }

  const database = getDatabase();
  const usuario = database.getFirstSync(
    'SELECT id_usuario, nome_completo, email_institucional, matricula, tipo_usuario FROM usuarios WHERE id_usuario = ?',
    [id_usuario]
  );

  if (!usuario) return null;

  const specificTable = usuario.tipo_usuario === 'Discente'
    ? 'discentes'
    : usuario.tipo_usuario === 'Docente'
      ? 'docentes'
      : 'servidores';
  const specificColumn = usuario.tipo_usuario === 'Discente'
    ? 'curso'
    : usuario.tipo_usuario === 'Docente'
      ? 'CNDB'
      : 'cpf';
  const specificData = database.getFirstSync(
    `SELECT ${specificColumn} FROM ${specificTable} WHERE id_usuario = ?`,
    [id_usuario]
  );

  return { ...usuario, ...(specificData || {}), interesses: getUserInterests(id_usuario) };
}

export function getUsers(excludeUserId) {
  const excludedId = Number(excludeUserId);
  if (Platform.OS === 'web') {
    return getWebUsers()
      .filter((user) => Number(user.id_usuario) !== excludedId)
      .map(({ id_usuario, nome_completo, tipo_usuario }) => ({ id_usuario, nome_completo, tipo_usuario }))
      .sort((first, second) => String(first.nome_completo).localeCompare(String(second.nome_completo)));
  }

  return getDatabase()
    .getAllSync(
      'SELECT id_usuario, nome_completo, tipo_usuario FROM usuarios WHERE id_usuario != ? ORDER BY nome_completo',
      [Number.isSafeInteger(excludedId) ? excludedId : 0]
    );
}

export function updatePushToken(id_usuario, token) {
  const userId = Number(id_usuario);
  const pushToken = String(token || '').trim();
  if (!Number.isSafeInteger(userId) || userId < 1 || !pushToken) {
    throw new Error('Não foi possível atualizar o token de notificações deste usuário.');
  }

  if (Platform.OS === 'web') {
    const users = getWebUsers();
    const userIndex = users.findIndex((user) => Number(user.id_usuario) === userId);
    if (userIndex < 0) throw new Error('Usuário não encontrado para atualizar o token push.');
    users[userIndex] = { ...users[userIndex], expo_push_token: pushToken };
    saveWebUsers(users);
    return;
  }

  const result = getDatabase().runSync(
    'UPDATE usuarios SET expo_push_token = ? WHERE id_usuario = ?',
    [pushToken, userId]
  );
  if (!result.changes) throw new Error('Usuário não encontrado para atualizar o token push.');
}

export async function sendEventPushNotifications(userIds, event) {
  const recipientIds = [...new Set((Array.isArray(userIds) ? userIds : []).map(Number))]
    .filter((id) => Number.isSafeInteger(id) && id > 0);
  if (!recipientIds.length) return 0;

  let users;
  if (Platform.OS === 'web') {
    users = getWebUsers().filter((user) => recipientIds.includes(Number(user.id_usuario)));
  } else {
    users = getDatabase().getAllSync(
      `SELECT expo_push_token FROM usuarios WHERE id_usuario IN (${recipientIds.map(() => '?').join(', ')})`,
      recipientIds
    );
  }

  return sendExpoEventPushNotifications(users.map((user) => user.expo_push_token), event);
}

export function updateUserProfile(id_usuario, payload) {
  const userId = Number(id_usuario);
  const name = String(payload.nome_completo || '').trim();
  const email = String(payload.email_institucional || '').trim().toLowerCase();
  const matricula = String(payload.matricula || '').trim();

  if (!Number.isSafeInteger(userId) || userId < 1) throw new Error('Usuário não autenticado.');
  if (!name || !email.includes('@')) throw new Error('Informe seu nome e um e-mail válido.');

  if (Platform.OS === 'web') {
    const users = getWebUsers();
    const userIndex = users.findIndex((user) => Number(user.id_usuario) === userId);
    if (userIndex < 0) throw new Error('Usuário não encontrado.');

    const currentUser = users[userIndex];
    const specificColumn = currentUser.tipo_usuario === 'Discente'
      ? 'curso'
      : currentUser.tipo_usuario === 'Docente'
        ? 'CNDB'
        : 'cpf';
    const specificValue = String(payload[specificColumn] || '').trim();
    if (!specificValue) throw new Error('Preencha o dado específico do seu perfil.');
    if (users.some((user) => Number(user.id_usuario) !== userId && user.email_institucional === email)) {
      throw new Error('E-mail institucional já cadastrado.');
    }
    if (matricula && users.some((user) => Number(user.id_usuario) !== userId && user.matricula === matricula)) {
      throw new Error('Matrícula já cadastrada.');
    }

    users[userIndex] = {
      ...currentUser,
      nome_completo: name,
      email_institucional: email,
      matricula: matricula || null,
      [specificColumn]: specificValue,
    };
    saveWebUsers(users);
    return { ...users[userIndex], interesses: getWebInterests(userId) };
  }

  const database = getDatabase();
  const currentUser = database.getFirstSync(
    'SELECT id_usuario, tipo_usuario FROM usuarios WHERE id_usuario = ?',
    [userId]
  );
  if (!currentUser) throw new Error('Usuário não encontrado.');

  const specificColumn = currentUser.tipo_usuario === 'Discente'
    ? 'curso'
    : currentUser.tipo_usuario === 'Docente'
      ? 'CNDB'
      : 'cpf';
  const specificValue = String(payload[specificColumn] || '').trim();
  if (!specificValue) throw new Error('Preencha o dado específico do seu perfil.');

  const emailInUse = database.getFirstSync(
    'SELECT id_usuario FROM usuarios WHERE email_institucional = ? AND id_usuario != ?',
    [email, userId]
  );
  if (emailInUse) throw new Error('E-mail institucional já cadastrado.');

  if (matricula) {
    const matriculaInUse = database.getFirstSync(
      'SELECT id_usuario FROM usuarios WHERE matricula = ? AND id_usuario != ?',
      [matricula, userId]
    );
    if (matriculaInUse) throw new Error('Matrícula já cadastrada.');
  }

  const specificTable = currentUser.tipo_usuario === 'Discente'
    ? 'discentes'
    : currentUser.tipo_usuario === 'Docente'
      ? 'docentes'
      : 'servidores';
  database.withTransactionSync(() => {
    database.runSync(
      'UPDATE usuarios SET nome_completo = ?, email_institucional = ?, matricula = ? WHERE id_usuario = ?',
      [name, email, matricula || null, userId]
    );
    const existingSpecificData = database.getFirstSync(
      `SELECT id_usuario FROM ${specificTable} WHERE id_usuario = ?`,
      [userId]
    );
    if (existingSpecificData) {
      database.runSync(
        `UPDATE ${specificTable} SET ${specificColumn} = ? WHERE id_usuario = ?`,
        [specificValue, userId]
      );
    } else {
      database.runSync(
        `INSERT INTO ${specificTable} (id_usuario, ${specificColumn}) VALUES (?, ?)`,
        [userId, specificValue]
      );
    }
  });

  return getUserById(userId);
}

export default { getDatabase };
