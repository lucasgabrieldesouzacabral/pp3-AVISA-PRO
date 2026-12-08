import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { WebView } from 'react-native-webview';

const pages = {
  login: require('../Telas/index.html'),
  cadastro: require('../Telas/cadastro.html'),
  inicio: require('../Telas/inicio.html'),
  calendario: require('../Telas/calendario.html'),
  notificacoes: require('../Telas/notificacoes.html'),
  'criar-evento': require('../Telas/criar-evento.html'),
  perfil: require('../Telas/perfil.html'),
  'editar-perfil': require('../Telas/editar-perfil.html'),
  'visualizar-evento': require('../Telas/visualizar-evento.html'),
};

const stylesheet = require('../Telas/css/styles.css');

async function readAssetText(asset) {
  if (Platform.OS === 'web') {
    const response = await fetch(asset.localUri || asset.uri);
    if (!response.ok) throw new Error(`Falha ao ler asset: ${response.status}`);
    return response.text();
  }

  if (!asset.localUri) throw new Error('O asset não foi baixado para o dispositivo.');
  return new File(asset.localUri).text();
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function normalizeInterestSearch(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function getEventInterestMatches(event, interests) {
  const eventText = normalizeInterestSearch(
    `${event.titulo || ''} ${event.descricao || ''} ${event.local || ''} ${(event.interesses || []).join(' ')}`
  );

  return (interests || []).filter((interest) => {
    const normalizedInterest = normalizeInterestSearch(interest);
    if (!normalizedInterest) return false;
    if (eventText.includes(normalizedInterest)) return true;

    const keywords = normalizedInterest.split(/\s+/).filter((keyword) => keyword.length > 2);
    return keywords.length > 1 && keywords.every((keyword) => eventText.includes(keyword));
  });
}

function renderInterestRecommendation(events, interests, matchesByEventId) {
  if (!interests.length) {
    return '<p class="interest-recommendation-note">Escolha seus interesses acadêmicos no <a href="perfil.html">perfil</a> para destacar eventos relacionados.</p>';
  }

  const matchedEvents = events.filter(
    (event) => (matchesByEventId.get(Number(event.id_evento)) || []).length
  );
  if (!matchedEvents.length) {
    return `<p class="interest-recommendation-note">Ainda não encontramos eventos relacionados a ${interests.map(escapeHtml).join(', ')}. Novos eventos compatíveis serão destacados aqui.</p>`;
  }

  const matchingInterests = [...new Set(matchedEvents.flatMap(
    (event) => matchesByEventId.get(Number(event.id_evento)) || []
  ))];
  return `<p class="interest-recommendation-note"><strong>Para você:</strong> ${matchedEvents.length} ${matchedEvents.length === 1 ? 'evento relacionado' : 'eventos relacionados'} a ${matchingInterests.map(escapeHtml).join(', ')}. Eles aparecem primeiro em cada categoria e estão identificados.</p>`;
}

function renderEvents(events, interests = []) {
  const eventList = events || [];
  const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const statusOrder = [
    { key: 'Todos', label: 'Todos' },
    { key: 'Confirmado', label: 'Confirmados' },
    { key: 'Pendente', label: 'Pendentes' },
    { key: 'Adiado', label: 'Adiados' },
    { key: 'Cancelado', label: 'Cancelados' },
  ];

  const matchesByEventId = new Map(eventList.map((event) => [
    Number(event.id_evento),
    getEventInterestMatches(event, interests),
  ]));
  const groupedEvents = eventList.reduce((groups, event) => {
    const groupKey = event.id_rejeitador ? 'Cancelado' : event.status;
    if (groups[groupKey]) groups[groupKey].push(event);
    return groups;
  }, { Confirmado: [], Pendente: [], Adiado: [], Cancelado: [] });
  Object.values(groupedEvents).forEach((group) => {
    group.sort((first, second) => {
      const matchDifference = (matchesByEventId.get(Number(second.id_evento)) || []).length
        - (matchesByEventId.get(Number(first.id_evento)) || []).length;
      return matchDifference || `${first.data_evento} ${first.horario}`.localeCompare(`${second.data_evento} ${second.horario}`);
    });
  });

  const filters = statusOrder.map(({ key, label }, index) => {
    const count = key === 'Todos' ? eventList.length : groupedEvents[key].length;
    return `<button class="event-filter${index === 0 ? ' active' : ''}" id="event-filter-${key.toLowerCase()}" type="button" role="tab" aria-selected="${index === 0}" aria-controls="event-filter-panel" tabindex="${index === 0 ? '0' : '-1'}" data-event-filter="${key}">
      <span>${label}</span><span class="event-filter-count">${count}</span>
    </button>`;
  }).join('');

  const groups = statusOrder.slice(1).filter(({ key }) => groupedEvents[key].length).map(({ key, label }) => `<section class="event-group" data-event-group="${key}">
    <div class="event-group-head"><h2>${label}</h2><span data-event-group-count>${groupedEvents[key].length}</span></div>
    <div class="event-group-list">${groupedEvents[key].map((event) => {
    const [year, month, day] = event.data_evento.split('-');
    const monthName = months[Number(month) - 1] || month;
    const searchableText = event.titulo;
    const eventInterestMatches = matchesByEventId.get(Number(event.id_evento)) || [];
    const statusLabel = event.id_rejeitador ? 'Recusado' : event.status;
    const statusClass = statusLabel === 'Pendente'
      ? 'badge pending'
      : statusLabel === 'Cancelado' || statusLabel === 'Recusado'
        ? 'badge cancelled'
        : statusLabel === 'Adiado'
          ? 'badge postponed'
          : 'badge';

    return `<article class="event-card stored-event" data-event-id="${escapeHtml(event.id_evento)}" data-event-search="${escapeHtml(searchableText)}" role="button" tabindex="0" aria-label="Visualizar ${escapeHtml(event.titulo)}">
      <div class="date-chip"><strong>${escapeHtml(day)}</strong><span>${escapeHtml(monthName)}</span></div>
      <div>
        <div class="event-top"><h2>${escapeHtml(event.titulo)}</h2><span class="${statusClass}">${escapeHtml(statusLabel)}</span></div>
        <div class="meta">
          <span>${escapeHtml(`${day} ${monthName} ${year} • ${event.horario}`)}</span>
          <span>${escapeHtml(event.local)}</span>
          <span>${escapeHtml(event.vagas_disponiveis)} vagas</span>
        </div>
        ${eventInterestMatches.length
          ? `<span class="event-interest-match">Relacionado a: ${eventInterestMatches.map(escapeHtml).join(', ')}</span>`
          : ''}
      </div>
    </article>`;
    }).join('')}</div>
  </section>`).join('');

  return `<div class="event-browser">
    ${renderInterestRecommendation(eventList, interests, matchesByEventId)}
    <div class="event-filters" role="tablist" aria-label="Filtrar eventos por status">${filters}</div>
    <div class="event-panel" id="event-filter-panel" role="tabpanel" aria-labelledby="event-filter-todos" tabindex="0">
      ${groups}
      <p class="event-filter-empty" data-event-filter-empty role="status" aria-live="polite" hidden></p>
    </div>
  </div>`;
}

function renderNotificationRecipients(users, currentUser) {
  const recipients = (users || []).filter(
    (recipient) => Number(recipient.id_usuario) !== Number(currentUser?.id_usuario)
  );

  if (!recipients.length) {
    return '<p class="notification-empty">Não há outras pessoas cadastradas.</p>';
  }

  return recipients.map((recipient) => `<label class="notification-recipient">
    <input type="checkbox" name="notifyUserIds" value="${escapeHtml(recipient.id_usuario)}" />
    <span><strong>${escapeHtml(recipient.nome_completo)}</strong><small>${escapeHtml(recipient.tipo_usuario || 'Usuário')}</small></span>
  </label>`).join('');
}

function renderProfileStats(events, user, profileActivity) {
  const loaded = profileActivity?.data;
  const currentUserId = Number(user?.id_usuario);
  const eventsById = new Map(events.map((event) => [Number(event.id_evento), event]));
  const createdEvents = events.filter((event) => (
    Number(event.id_organizador_principal) === currentUserId
  )).length;
  const activeSubscriptions = (loaded?.inscricoes || []).filter((subscription) => {
    const event = eventsById.get(Number(subscription.id_evento));
    return event && event.status !== 'Cancelado';
  }).length;
  const activeWaitlistEntries = (loaded?.lista_espera || []).filter((entry) => {
    const event = eventsById.get(Number(entry.id_evento));
    return event && event.status !== 'Cancelado';
  }).length;
  const unavailable = loaded ? '' : profileActivity?.error
    ? `<span class="profile-stats-feedback">${escapeHtml(profileActivity.error)}</span>`
    : '';
  const counts = [
    createdEvents,
    loaded ? activeSubscriptions : '—',
    loaded ? activeWaitlistEntries : '—',
  ];

  return `<div class="stat-item"><strong>${counts[0]}</strong><span>Eventos criados</span></div>
    <div class="stat-item"><strong>${counts[1]}</strong><span>Inscrições ativas</span></div>
    <div class="stat-item"><strong>${counts[2]}</strong><span>Lista de espera</span></div>${unavailable}`;
}

function renderRecentHistory(events, user) {
  const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const isModerator = ['Docente', 'Servidor'].includes(user?.tipo_usuario);
  const userEvents = events
    .filter((event) => isModerator
      ? Number(event.id_confirmador) === Number(user?.id_usuario)
      : Number(event.id_organizador_principal) === Number(user?.id_usuario))
    .sort((first, second) => String(second.data_confirmacao || second.data_criacao || '').localeCompare(String(first.data_confirmacao || first.data_criacao || '')));

  if (!userEvents.length) {
    return isModerator
      ? '<p>Você ainda não confirmou nenhum evento.</p>'
      : '<p>Você ainda não criou eventos.</p>';
  }

  const historyItems = userEvents.map((event, index) => {
    const activityDate = isModerator
      ? String(event.data_confirmacao || event.data_criacao || event.data_evento)
      : String(event.data_criacao || event.data_evento);
    const [year, month, day] = activityDate.split(/[T ]/)[0].split('-');
    const dateLabel = `${day} ${months[Number(month) - 1] || ''}`.trim();
    const description = isModerator
      ? Number(event.id_confirmador) === Number(event.id_organizador_principal)
        ? 'Você criou este evento já confirmado.'
        : `Você confirmou este evento criado por ${escapeHtml(event.nome_organizador || 'um discente')}.`
      : `Você criou este evento. Status: ${escapeHtml(event.status)}.`;

    return `<div class="timeline-item" data-history-item${index >= 3 ? ' hidden' : ''}>
      <span class="dot"></span>
      <div><strong>${escapeHtml(event.titulo)}</strong><p>${description}</p></div>
      <time>${escapeHtml(dateLabel)}</time>
    </div>`;
  }).join('');

  const historyToggle = userEvents.length > 3
    ? '<button class="history-toggle" type="button" data-history-toggle aria-expanded="false">Ver tudo</button>'
    : '';

  return `${historyItems}${historyToggle}`;
}

function formatDate(value) {
  const dateParts = String(value || '').split(/[T ]/)[0].split('-');
  return dateParts.length === 3 ? `${dateParts[2]}/${dateParts[1]}/${dateParts[0]}` : 'Não informado';
}

function formatNotificationDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Agora';
  return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function renderNotifications(notifications) {
  if (!notifications.length) {
    return '<div class="notification-empty"><strong>Tudo em dia</strong><p>Você ainda não recebeu nenhuma notificação.</p></div>';
  }

  return notifications.map((notification) => `
    <article class="notification-item${Number(notification.lida) ? '' : ' unread'}">
      <span class="notification-icon" aria-hidden="true">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></svg>
      </span>
      <div class="notification-content">
        <p>${escapeHtml(notification.mensagem)}</p>
        <time>${escapeHtml(formatNotificationDate(notification.data_envio))}</time>
      </div>
      ${Number(notification.lida) ? '' : `<button class="notification-read" type="button" data-notification-id="${escapeHtml(notification.id_notificacao)}">Marcar como lida</button>`}
    </article>`
  ).join('');
}

function renderEventSubscription(event, user) {
  const isCreator = Number(event?.id_organizador_principal) === Number(user?.id_usuario);
  const remainingSpots = Number(event?.vagas_disponiveis || 0);
  const remainingCollaborators = Number(event?.colaboradores_disponiveis || 0);
  const subscribers = event?.inscricoes || [];
  const waitlist = event?.lista_espera || [];
  const userSubscription = subscribers.find((subscription) => Number(subscription.id_usuario) === Number(user?.id_usuario));
  const userWaitlistEntry = waitlist.find((entry) => Number(entry.id_usuario) === Number(user?.id_usuario));

  if (isCreator) {
    return `
      <section class="event-subscription">
        <div>
          <span class="page-kicker">Lista de inscritos</span>
          <h2>Participantes confirmados</h2>
        </div>
        <form data-form-type="exportEventSubscriberReport">
          <input type="hidden" name="id_evento" value="${escapeHtml(event.id_evento)}" />
          <button class="btn btn-secondary" type="submit">Exportar inscritos (CSV)</button>
        </form>
        ${!subscribers.length
          ? '<p class="event-subscription-empty">Ainda não há inscrições para este evento.</p>'
          : `<ul class="subscriber-list">${subscribers.map((subscription) => `
              <li>
                <div>
                  <strong>${escapeHtml(subscription.nome_completo || 'Usuário')}</strong>
                  <small>${escapeHtml(subscription.tipo_inscricao || 'Participante')}</small>
                </div>
                <span>${escapeHtml(subscription.tipo_usuario || 'Usuário')}</span>
              </li>
            `).join('')}</ul>`}
        <div class="event-waitlist-heading">
          <span class="page-kicker">Lista de espera</span>
          <h2>Pessoas aguardando vaga</h2>
        </div>
        ${!waitlist.length
          ? '<p class="event-subscription-empty">A lista de espera está vazia.</p>'
          : `<ul class="subscriber-list waitlist-list">${waitlist.map((entry) => `
              <li class="waitlist-item">
                <span class="waitlist-position" aria-label="Posição ${escapeHtml(entry.posicao)}">${escapeHtml(entry.posicao)}</span>
                <div class="waitlist-person">
                  <strong>${escapeHtml(entry.nome_completo || 'Usuário')}</strong>
                  <small>${escapeHtml(entry.tipo_usuario || 'Usuário')}</small>
                </div>
                <span class="waitlist-type">${escapeHtml(entry.tipo_inscricao || 'Participante')}</span>
              </li>
            `).join('')}</ul>`}
      </section>
    `;
  }

  if (!user?.id_usuario) {
    return `
      <section class="event-subscription">
        <div>
          <span class="page-kicker">Inscrição</span>
          <h2>Entre para se inscrever</h2>
        </div>
        <p>Faça login para confirmar sua presença neste evento.</p>
      </section>
    `;
  }

  if (userWaitlistEntry) {
    return `
      <section class="event-subscription event-subscription-waitlist subscribed">
        <div>
          <span class="page-kicker">Lista de espera</span>
          <h2>Você está aguardando uma vaga</h2>
        </div>
        <div class="waitlist-status">
          <span class="waitlist-position" aria-label="Sua posição é ${escapeHtml(userWaitlistEntry.posicao)}">${escapeHtml(userWaitlistEntry.posicao)}</span>
          <p>Você está na posição <strong>${escapeHtml(userWaitlistEntry.posicao)}</strong> para ${escapeHtml(userWaitlistEntry.tipo_inscricao.toLowerCase())}. Sua inscrição será confirmada automaticamente se uma vaga for liberada.</p>
        </div>
        <form data-form-type="leaveEventWaitlist">
          <input type="hidden" name="id_evento" value="${escapeHtml(event.id_evento)}" />
          <button class="btn btn-secondary" type="submit">Sair da lista de espera</button>
        </form>
      </section>
    `;
  }

  if (userSubscription) {
    return `
      <section class="event-subscription subscribed">
        <div>
          <span class="page-kicker">Inscrição</span>
          <h2>Você já está inscrito</h2>
        </div>
        <p>Sua inscrição como ${escapeHtml(userSubscription.tipo_inscricao.toLowerCase())} está confirmada.</p>
        <form data-form-type="cancelEventRegistration">
          <input type="hidden" name="id_evento" value="${escapeHtml(event.id_evento)}" />
          <button class="btn btn-secondary" type="submit">Cancelar minha inscrição</button>
        </form>
      </section>
    `;
  }

  if (event?.status !== 'Confirmado') {
    return `
      <section class="event-subscription">
        <div>
          <span class="page-kicker">Inscrição</span>
          <h2>Inscrições encerradas</h2>
        </div>
        <p>Este evento só aceita inscrições quando estiver confirmado.</p>
      </section>
    `;
  }

  const hasCollaboratorOption = Number(event?.suporte_terceiros) === 1;
  const allSpotsFull = remainingSpots < 1 && (!hasCollaboratorOption || remainingCollaborators < 1);
  const signupOptions = [
    remainingSpots > 0
      ? `<option value="Participante">Participante (${escapeHtml(remainingSpots)} vaga(s))</option>`
      : '<option value="Participante" data-waitlist="true">Participante · entrar na lista de espera</option>',
  ];
  if (hasCollaboratorOption) {
    signupOptions.push(remainingCollaborators > 0
      ? `<option value="Colaborador">Colaborador (${escapeHtml(remainingCollaborators)} vaga(s))</option>`
      : '<option value="Colaborador" data-waitlist="true">Colaborador · entrar na lista de espera</option>');
  }

  return `
    <section class="event-subscription${allSpotsFull ? ' event-subscription-waitlist' : ''}">
      <div>
        <span class="page-kicker">Inscrição</span>
        <h2>${allSpotsFull ? 'Evento lotado — entre na lista de espera' : 'Quero participar'}</h2>
      </div>
      ${allSpotsFull
        ? '<p>Sem vagas disponíveis no momento. Entre na fila e sua inscrição será confirmada automaticamente quando surgir uma vaga.</p>'
        : ''}
      <form data-form-type="subscribeEvent">
        <input type="hidden" name="id_evento" value="${escapeHtml(event.id_evento)}" />
        <div class="event-action-fields">
          <label>
            Tipo de inscrição
            <select name="tipo_inscricao" required>
              ${signupOptions.join('')}
            </select>
          </label>
        </div>
        <p class="subscription-capacity">${escapeHtml(remainingSpots)} vaga(s) para participantes · ${escapeHtml(remainingCollaborators)} para colaboradores</p>
        <button class="btn" type="submit">${allSpotsFull ? 'Entrar na lista de espera' : 'Continuar'}</button>
      </form>
    </section>
  `;
}

function renderEventActions(event, user) {
  if (Number(event?.id_organizador_principal) !== Number(user?.id_usuario)) return '';
  if (event.status === 'Cancelado') {
    return `<div class="event-actions-note">Este evento já está marcado como <strong>${escapeHtml(event.status.toLowerCase())}</strong>.</div>`;
  }

  return `<section class="event-owner-actions">
    <div>
      <span class="page-kicker">Ações do organizador</span>
      <h2>Precisa atualizar este evento?</h2>
      <p>Você pode cancelar ou informar uma nova data. A justificativa é opcional.</p>
    </div>
    <div class="event-action-grid">
      <form class="event-action-card cancel-action" data-form-type="eventAction">
        <input type="hidden" name="id_evento" value="${escapeHtml(event.id_evento)}" />
        <input type="hidden" name="action" value="cancel" />
        <label for="cancel-justification">Justificativa <span>(opcional)</span></label>
        <textarea id="cancel-justification" name="justification" rows="3" placeholder="Conte, se quiser, por que o evento foi cancelado."></textarea>
        <button class="btn btn-danger" type="submit">Cancelar evento</button>
      </form>
      <form class="event-action-card" data-form-type="eventAction">
        <input type="hidden" name="id_evento" value="${escapeHtml(event.id_evento)}" />
        <input type="hidden" name="action" value="reschedule" />
        <div class="event-action-fields">
          <label>Nova data<input type="date" name="date" value="${escapeHtml(event.data_evento)}" required /></label>
          <label>Novo horário<input type="time" name="time" value="${escapeHtml(event.horario)}" required /></label>
        </div>
        <label for="reschedule-justification">Justificativa <span>(opcional)</span></label>
        <textarea id="reschedule-justification" name="justification" rows="3" placeholder="Conte, se quiser, o motivo da remarcação."></textarea>
        <button class="btn btn-secondary" type="submit">Remarcar evento</button>
      </form>
    </div>
  </section>`;
}

function renderEventModeration(event, user) {
  const canConfirm = ['Docente', 'Servidor'].includes(user?.tipo_usuario);
  if (!canConfirm || event.tipo_organizador !== 'Discente' || !['Pendente', 'Adiado'].includes(event.status)) return '';

  return `<section class="event-moderation" style="display:block">
    <div>
      <span class="page-kicker">Avaliação institucional</span>
      <h2>Este evento aguarda confirmação</h2>
      <p>Confirme a criação para liberar o evento como aprovado para os participantes.</p>
    </div>
    <div class="moderation-actions" style="display:flex;flex-direction:column;align-items:stretch;width:100%">
      <form data-form-type="confirmEvent" style="display:flex;flex-direction:column;width:100%">
        <input type="hidden" name="id_evento" value="${escapeHtml(event.id_evento)}" />
        <button class="btn" type="submit" style="display:block;width:100%">Confirmar criação do evento</button>
      </form>
      <form class="reject-form" data-form-type="rejectEvent" style="display:flex;flex-direction:column;width:100%">
        <input type="hidden" name="id_evento" value="${escapeHtml(event.id_evento)}" />
        <button class="btn btn-danger" type="submit" style="display:block;width:100%">Recusar criação</button>
        <label for="reject-justification">Justificativa obrigatória</label>
        <textarea id="reject-justification" name="justification" rows="3" required placeholder="Explique por que a criação foi recusada."></textarea>
      </form>
    </div>
  </section>`;
}

function addBridge(html, css, route, user, users, events, notifications, selectedEvent, interests, profileActivity) {
  const profileData = JSON.stringify({
    id_usuario: user?.id_usuario || null,
    interesses: interests || user?.interesses || [],
  });
  const bridge = `
    <script>
      window.__AVISA_PROFILE__ = ${profileData};

      document.addEventListener('click', function (event) {
        const detailsToggle = event.target.closest('[data-details-toggle]');
        if (detailsToggle) {
          const details = detailsToggle.closest('.event-preview').querySelector('[data-event-details]');
          const expanded = detailsToggle.getAttribute('aria-expanded') === 'true';
          details.hidden = expanded;
          detailsToggle.setAttribute('aria-expanded', String(!expanded));
          detailsToggle.textContent = expanded ? 'Ver mais informações' : 'Ver menos informações';
          return;
        }
        const toggle = event.target.closest('[data-history-toggle]');
        if (!toggle) return;

        const timeline = toggle.closest('.timeline');
        const expanded = toggle.getAttribute('aria-expanded') !== 'true';
        timeline.querySelectorAll('[data-history-item]').forEach(function (item, index) {
          if (index < 3) return;
          item.hidden = !expanded;
          item.classList.remove('history-item-entering');
          if (expanded) {
            void item.offsetWidth;
            item.classList.add('history-item-entering');
          }
        });
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.textContent = expanded ? 'Ver menos' : 'Ver tudo';
      });

      function selectEventFilter(tab) {
        const tabs = Array.from(document.querySelectorAll('[data-event-filter]'));
        const panel = document.getElementById('event-filter-panel');

        tabs.forEach(function (item) {
          const selected = item === tab;
          item.classList.toggle('active', selected);
          item.setAttribute('aria-selected', String(selected));
          item.tabIndex = selected ? 0 : -1;
        });

        panel.setAttribute('aria-labelledby', tab.id);
        updateEventResults(true);
      }

      function normalizeEventSearch(value) {
        return value.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLowerCase().trim();
      }

      function updateEventResults(animate) {
        const activeTab = document.querySelector('[data-event-filter][aria-selected="true"]');
        const groups = Array.from(document.querySelectorAll('[data-event-group]'));
        const emptyState = document.querySelector('[data-event-filter-empty]');
        const searchInput = document.getElementById('event-search-input');
        if (!emptyState) return;

        const query = normalizeEventSearch(searchInput ? searchInput.value : '');
        const filter = activeTab ? activeTab.dataset.eventFilter : 'Todos';
        let totalMatches = 0;
        let visibleMatches = 0;

        groups.forEach(function (group) {
          const cards = Array.from(group.querySelectorAll('[data-event-id]'));
          let groupMatches = 0;

          cards.forEach(function (card) {
            const title = card.dataset.eventSearch || card.querySelector('.event-top h2')?.textContent || '';
            const matchesSearch = normalizeEventSearch(title).includes(query);
            const matchesStatus = filter === 'Todos' || group.dataset.eventGroup === filter;
            const visible = matchesSearch && matchesStatus;
            card.hidden = !visible;
            if (matchesSearch) groupMatches += 1;
            if (visible) visibleMatches += 1;
          });

          totalMatches += groupMatches;
          group.querySelector('[data-event-group-count]').textContent = groupMatches;
          const visible = filter === 'Todos' ? groupMatches > 0 : group.dataset.eventGroup === filter && groupMatches > 0;
          group.classList.remove('is-entering');
          group.hidden = !visible;
          if (visible && animate) {
            void group.offsetWidth;
            group.classList.add('is-entering');
          }
        });

        document.querySelectorAll('[data-event-filter]').forEach(function (tab) {
          const countElement = tab.querySelector('.event-filter-count');
          const count = tab.dataset.eventFilter === 'Todos'
            ? totalMatches
            : groups.find(function (group) {
              return group.dataset.eventGroup === tab.dataset.eventFilter;
            })?.querySelector('[data-event-group-count]').textContent || '0';
          countElement.textContent = count;
        });

        emptyState.hidden = visibleMatches > 0;
        if (visibleMatches > 0) return;
        if (query) {
          emptyState.textContent = 'Nenhum evento encontrado com essa busca e esse filtro.';
        } else if (filter !== 'Todos') {
          emptyState.textContent = 'Nenhum evento neste status.';
        } else {
          emptyState.textContent = 'Ainda não há eventos armazenados.';
        }
      }

      document.addEventListener('click', function (event) {
        const tab = event.target.closest('[data-event-filter]');
        if (tab) selectEventFilter(tab);
      });

      document.addEventListener('keydown', function (event) {
        const tab = event.target.closest('[role="tab"][data-event-filter]');
        if (!tab) return;

        const tabs = Array.from(document.querySelectorAll('[role="tab"][data-event-filter]'));
        const currentIndex = tabs.indexOf(tab);
        let nextIndex;

        if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
        else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
        else if (event.key === 'Home') nextIndex = 0;
        else if (event.key === 'End') nextIndex = tabs.length - 1;
        else return;

        event.preventDefault();
        tabs[nextIndex].focus();
        selectEventFilter(tabs[nextIndex]);
      });

      function bindEventSearch() {
        const searchInput = document.getElementById('event-search-input');
        if (!searchInput) return;

        const updateSearch = function () {
          updateEventResults(false);
        };
        searchInput.addEventListener('input', updateSearch);
        searchInput.addEventListener('search', updateSearch);
        updateEventResults(false);
      }

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindEventSearch, { once: true });
      } else {
        bindEventSearch();
      }

      document.addEventListener('click', function (event) {
        const eventCard = event.target.closest('[data-event-id]');
        if (!eventCard) return;
        const message = JSON.stringify({ type: 'viewEvent', id_evento: Number(eventCard.dataset.eventId) });
        if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(message);
        else window.parent.postMessage(message, '*');
      });

      document.addEventListener('keydown', function (event) {
        const eventCard = event.target.closest('[data-event-id]');
        if (!eventCard || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        eventCard.click();
      });

      document.addEventListener('click', function (event) {
        const readButton = event.target.closest('[data-notification-id]');
        if (!readButton) return;
        event.preventDefault();
        event.stopPropagation();
        const message = JSON.stringify({ type: 'markNotificationAsRead', id_notificacao: Number(readButton.dataset.notificationId) });
        if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(message);
        else window.parent.postMessage(message, '*');
      });

      document.addEventListener('click', function (event) {
        const markAllButton = event.target.closest('[data-mark-all-notifications]');
        if (!markAllButton) return;
        event.preventDefault();
        event.stopPropagation();
        const message = JSON.stringify({ type: 'markAllNotificationsAsRead' });
        if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(message);
        else window.parent.postMessage(message, '*');
      });

      document.addEventListener('click', function (event) {
        const link = event.target.closest('a');
        if (!link || !link.getAttribute('href')) return;
        const href = link.getAttribute('href');
        if (href === 'index.html' || href === 'cadastro.html' || href === 'inicio.html' || href === 'calendario.html' || href === 'notificacoes.html' || href === 'criar-evento.html' || href === 'perfil.html' || href === 'editar-perfil.html') {
          event.preventDefault();
          const message = JSON.stringify({ type: 'route', route: href });
          if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(message);
          else window.parent.postMessage(message, '*');
        }
      });

      document.addEventListener('submit', function (event) {
        event.preventDefault();
        const formElement = event.target;
        const form = new FormData(formElement);
        const data = Object.fromEntries(form.entries());
        if ('${route}' === 'criar-evento') {
          data.notifyUserIds = form.getAll('notifyUserIds');
          data.eventInterests = form.getAll('eventInterests');
        }
        const selectedOption = formElement.querySelector('[name="tipo_inscricao"] option:checked');
        const formType = formElement.getAttribute('data-form-type') === 'subscribeEvent'
          && selectedOption?.dataset.waitlist === 'true'
          ? 'joinEventWaitlist'
          : formElement.getAttribute('data-form-type');
        const message = JSON.stringify({
          type: formType || ('${route}' === 'cadastro' ? 'register' : '${route}' === 'criar-evento' ? 'createEvent' : '${route}' === 'editar-perfil' ? 'updateProfile' : 'login'),
          ...data,
          password: data.password
        });
        if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(message);
        else window.parent.postMessage(message, '*');
      });
    </script>
  `;

  const pageWithoutExternalStylesheet = html.replace(
    /<link[^>]+href=["']css\/styles\.css["'][^>]*>/i,
    ''
  );

  const currentUser = user || {};
  const initials = (currentUser.nome_completo || 'Usuário')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((name) => name[0])
    .join('')
    .toUpperCase();
  const specificField = currentUser.tipo_usuario === 'Docente'
    ? { label: 'CNDB', value: currentUser.CNDB }
    : currentUser.tipo_usuario === 'Servidor'
      ? { label: 'CPF', value: currentUser.cpf }
      : { label: 'Curso', value: currentUser.curso };
  const personalizedPage = pageWithoutExternalStylesheet
    .replaceAll('{{NOME_USUARIO}}', currentUser.nome_completo || 'Usuário')
    .replaceAll('{{EMAIL_USUARIO}}', currentUser.email_institucional || '')
    .replaceAll('{{MATRICULA_USUARIO}}', currentUser.matricula || '')
    .replaceAll('{{CURSO_USUARIO}}', currentUser.curso || '')
    .replaceAll('{{TIPO_USUARIO}}', currentUser.tipo_usuario || '')
    .replaceAll('{{DADO_ESPECIFICO_ROTULO}}', specificField.label)
    .replaceAll('{{DADO_ESPECIFICO}}', specificField.value || '')
    .replaceAll('{{DADO_ESPECIFICO_CHAVE}}', currentUser.tipo_usuario === 'Docente' ? 'CNDB' : currentUser.tipo_usuario === 'Servidor' ? 'cpf' : 'curso')
    .replaceAll('{{EDIT_PROFILE_NOME}}', escapeHtml(currentUser.nome_completo || ''))
    .replaceAll('{{EDIT_PROFILE_EMAIL}}', escapeHtml(currentUser.email_institucional || ''))
    .replaceAll('{{EDIT_PROFILE_MATRICULA}}', escapeHtml(currentUser.matricula || ''))
    .replaceAll('{{EDIT_PROFILE_DADO}}', escapeHtml(specificField.value || ''))
    .replaceAll('{{EDIT_PROFILE_TIPO}}', escapeHtml(currentUser.tipo_usuario || ''))
    .replaceAll('{{INICIAIS_USUARIO}}', initials);

  const supportNeeded = Number(selectedEvent?.suporte_terceiros) === 1;
  const pageWithEventDetails = route === 'visualizar-evento' && selectedEvent
    ? personalizedPage
      .replaceAll('{{EVENT_TITLE}}', escapeHtml(selectedEvent.titulo))
      .replaceAll('{{EVENT_STATUS_CLASS}}', selectedEvent.status === 'Pendente' ? 'pending' : selectedEvent.id_rejeitador ? 'cancelled' : selectedEvent.status === 'Cancelado' ? 'cancelled' : selectedEvent.status === 'Adiado' ? 'postponed' : '')
      .replaceAll('{{EVENT_STATUS}}', escapeHtml(selectedEvent.id_rejeitador ? 'Recusado' : selectedEvent.status))
      .replaceAll('{{EVENT_DESCRIPTION}}', escapeHtml(selectedEvent.descricao))
      .replaceAll('{{EVENT_ID}}', escapeHtml(selectedEvent.id_evento))
      .replaceAll('{{EVENT_DATE}}', escapeHtml(formatDate(selectedEvent.data_evento)))
      .replaceAll('{{EVENT_TIME}}', escapeHtml(selectedEvent.horario))
      .replaceAll('{{EVENT_LOCATION}}', escapeHtml(selectedEvent.local))
      .replaceAll('{{EVENT_SPOTS}}', escapeHtml(selectedEvent.vagas_disponiveis))
      .replaceAll('{{EVENT_COLLABORATOR_SPOTS}}', escapeHtml(selectedEvent.colaboradores_disponiveis || 0))
      .replaceAll('{{EVENT_SUPPORT}}', supportNeeded ? 'Sim' : 'Não')
      .replaceAll('{{EVENT_SUPPORT_DETAILS}}', escapeHtml(selectedEvent.suporte_detalhes || 'Não informado'))
      .replaceAll('{{EVENT_ORGANIZER}}', escapeHtml(selectedEvent.nome_organizador || 'Não informado'))
      .replaceAll('{{EVENT_CREATED_AT}}', escapeHtml(formatDate(selectedEvent.data_criacao)))
      .replaceAll('{{EVENT_STATUS_REASON}}', escapeHtml(selectedEvent.justificativa_status || 'Não informada'))
      .replaceAll('{{EVENT_MODERATION_LABEL}}', selectedEvent.id_rejeitador ? 'Recusado por' : 'Confirmado por')
      .replaceAll('{{EVENT_MODERATION_PERSON}}', escapeHtml(selectedEvent.id_rejeitador ? (selectedEvent.nome_rejeitador || 'Não informado') : (selectedEvent.nome_confirmador || 'Ainda não confirmado')))
      .replaceAll('{{EVENT_SUBSCRIPTION}}', renderEventSubscription(selectedEvent, user))
      .replaceAll('{{EVENT_ACTIONS}}', renderEventActions(selectedEvent, user))
      .replaceAll('{{EVENT_MODERATION_ACTION}}', renderEventModeration(selectedEvent, user))
    : personalizedPage;
  const pageWithNotificationRecipients = route === 'criar-evento'
    ? pageWithEventDetails.replace('{{EVENT_NOTIFICATION_USERS}}', renderNotificationRecipients(users, user))
    : pageWithEventDetails;

  const calendarEventsJson = JSON.stringify(events || []).replace(/</g, '\\u003c');
  const pageWithCalendar = route === 'calendario'
    ? pageWithNotificationRecipients.replace('{{CALENDAR_EVENTS_JSON}}', calendarEventsJson)
    : pageWithNotificationRecipients;
  const pageWithEvents = route === 'inicio'
    ? pageWithCalendar.replace(
      /<section class="event-list">[\s\S]*?<\/section>/,
      `<section class="event-list">${renderEvents(events, interests || user?.interesses || [])}</section>`
    )
    : pageWithCalendar;
  const profileContent = route === 'perfil' ? renderProfileStats(events, user, profileActivity) : null;
  const pageWithHistory = route === 'perfil'
    ? pageWithEvents
      .replace('{{PROFILE_STATS}}', profileContent)
      .replace('<div class="timeline">', `<div class="timeline">${renderRecentHistory(events, user)}`)
    : pageWithEvents;
  const pageWithNotifications = route === 'notificacoes'
    ? pageWithHistory
      .replace('<div class="notification-list"></div>', `<div class="notification-list">${renderNotifications(notifications || [])}</div>`)
      .replace('{{NOTIFICATION_COUNT}}', String((notifications || []).filter((notification) => !Number(notification.lida)).length))
    : pageWithHistory;
  return pageWithNotifications.replace(
    '</head>',
    `<style>${css}</style>${bridge}</head>`
  );
}

export default function HtmlRoute({ route, user, interests, users, events, profileActivity, notifications, selectedEvent, onMessage }) {
  const [html, setHtml] = useState('');
  const [loadError, setLoadError] = useState('');
  const routeUsers = route === 'criar-evento' ? users : null;
  const routeEvents = ['inicio', 'calendario', 'perfil'].includes(route) ? events : null;
  const routeProfileActivity = route === 'perfil' ? profileActivity : null;
  const routeNotifications = route === 'notificacoes' ? notifications : null;
  const routeSelectedEvent = route === 'visualizar-evento' ? selectedEvent : null;
  const routeInterests = ['inicio', 'perfil'].includes(route) ? interests : null;

  useEffect(() => {
    let active = true;
    setHtml('');
    setLoadError('');

    async function loadPage() {
      try {
        const [pageAsset, stylesheetAsset] = await Promise.all([
          Asset.loadAsync(pages[route]),
          Asset.loadAsync(stylesheet),
        ]);
        const [pageContent, css] = await Promise.all([
          readAssetText(pageAsset[0]),
          readAssetText(stylesheetAsset[0]),
        ]);

        if (active) {
          setHtml(addBridge(
            pageContent,
            css,
            route,
            user,
            routeUsers || [],
            routeEvents || [],
            routeNotifications || [],
            routeSelectedEvent,
            interests,
            routeProfileActivity
          ));
        }
      } catch (error) {
        if (active) setLoadError(error?.message || 'Não foi possível carregar esta tela.');
      }
    }

    loadPage();
    return () => {
      active = false;
    };
  }, [route, user, routeUsers, routeEvents, routeNotifications, routeSelectedEvent, routeInterests, routeProfileActivity]);

  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;

    const handleWebMessage = (event) => {
      if (event.source === window) return;
      onMessage(event.data);
    };

    window.addEventListener('message', handleWebMessage);
    return () => window.removeEventListener('message', handleWebMessage);
  }, [onMessage]);

  if (!html) {
    return (
      <View style={styles.loading}>
        {loadError ? <Text style={styles.error}>{loadError}</Text> : <ActivityIndicator />}
      </View>
    );
  }

  if (Platform.OS === 'web') {
    return React.createElement('iframe', {
      title: 'AVISA',
      srcDoc: html,
      style: styles.webFrame,
    });
  }

  return <WebView originWhitelist={['*']} source={{ html }} onMessage={(event) => onMessage(event.nativeEvent.data)} />;
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  error: {
    color: '#b42318',
    textAlign: 'center',
  },
  webFrame: {
    width: '100%',
    height: '100%',
    border: 0,
  },
});