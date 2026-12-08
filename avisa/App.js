import React, { useEffect, useRef, useState } from 'react';
import { AppState, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import discenteAuthRoutes from './services/discenteAuth';
import {
  getPushNotificationUnavailableReason,
  registerForPushNotificationsAsync,
  requestLocalNotificationPermissionAsync,
  showLocalNotificationAsync,
} from './services/pushNotifications';
import HtmlRoute from './screens/HtmlRoutes..js';

function notificationsAreEqual(current, next) {
  return current.length === next.length && current.every((notification, index) => {
    const nextNotification = next[index];
    if (!nextNotification) return false;
    const keys = Object.keys(notification);
    return keys.length === Object.keys(nextNotification).length
      && keys.every((key) => notification[key] === nextNotification[key]);
  });
}

function escapeCsvCell(value) {
  const text = String(value ?? '');
  const safeText = /^[\t\r\n ]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}

function createSubscriberCsv(subscribers) {
  const columns = [
    ['Nome completo', 'nome_completo'],
    ['Tipo de inscrição', 'tipo_inscricao'],
    ['Tipo de usuário', 'tipo_usuario'],
    ['Matrícula', 'matricula'],
    ['CPF', 'cpf'],
    ['CNDB', 'CNDB'],
  ];
  return `${columns.map(([label]) => escapeCsvCell(label)).join(',')}\r\n${subscribers
    .map((subscriber) => columns.map(([, key]) => escapeCsvCell(subscriber[key])).join(','))
    .join('\r\n')}`;
}

function encodeCsvAsUtf16LE(csv) {
  const bytes = new Uint8Array(2 + csv.length * 2);
  bytes[0] = 0xff;
  bytes[1] = 0xfe;

  for (let index = 0; index < csv.length; index += 1) {
    const codeUnit = csv.charCodeAt(index);
    bytes[2 + index * 2] = codeUnit & 0xff;
    bytes[3 + index * 2] = codeUnit >>> 8;
  }

  return bytes;
}

function createSubscriberFilename(eventTitle) {
  const safeTitle = String(eventTitle || 'evento')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'evento';
  return `inscritos-${safeTitle}-${Date.now()}.csv`;
}

export default function App() {
  const [route, setRoute] = useState('login');
  const [user, setUser] = useState(null);
  const [academicInterests, setAcademicInterests] = useState([]);
  const [events, setEvents] = useState([]);
  const [profileActivity, setProfileActivity] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [alertDialog, setAlertDialog] = useState(null);
  const seenNotificationIds = useRef(new Set());

  const showAlert = (title, message, type = 'success') => {
    setAlertDialog({ title, message, type });
  };

  useEffect(() => {
    const onLoad = async () => {
      await discenteAuthRoutes.init();
      setEvents(await discenteAuthRoutes.getEvents());
    };

    onLoad();
  }, []);

  useEffect(() => {
    const userId = Number(user?.id_usuario);
    if (!Number.isSafeInteger(userId) || userId < 1) {
      seenNotificationIds.current = new Set();
      return undefined;
    }

    let active = true;
    let initialized = false;
    let isPolling = false;
    let ready = false;
    let canShowLocalNotifications = false;
    seenNotificationIds.current = new Set();

    const pollNotifications = async () => {
      if (!active || !ready || AppState.currentState !== 'active' || isPolling) return;

      isPolling = true;
      try {
        const latestNotifications = await discenteAuthRoutes.getNotifications(userId);
        if (!active) return;

        setNotifications((current) => (
          notificationsAreEqual(current, latestNotifications) ? current : latestNotifications
        ));
        const seenIds = seenNotificationIds.current;
        if (!initialized) {
          latestNotifications.forEach((notification) => seenIds.add(Number(notification.id_notificacao)));
          initialized = true;
          return;
        }

        const newNotifications = latestNotifications.filter(
          (notification) => !seenIds.has(Number(notification.id_notificacao))
        );
        newNotifications.forEach((notification) => seenIds.add(Number(notification.id_notificacao)));

        if (canShowLocalNotifications) {
          for (const notification of newNotifications) {
            try {
              await showLocalNotificationAsync(notification);
            } catch (error) {
              console.error('Não foi possível exibir uma notificação local do AVISA.', error);
            }
          }
        }
      } catch (error) {
        console.error('Não foi possível verificar novas notificações do AVISA.', error);
      } finally {
        isPolling = false;
      }
    };

    const initializeNotifications = async () => {
      try {
        canShowLocalNotifications = await requestLocalNotificationPermissionAsync();
      } catch (error) {
        console.error('Não foi possível solicitar permissão para notificações locais.', error);
      }
      ready = true;
      await pollNotifications();
    };

    const intervalId = setInterval(pollNotifications, 5000);
    const appStateSubscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') pollNotifications();
    });

    initializeNotifications();

    return () => {
      active = false;
      clearInterval(intervalId);
      appStateSubscription.remove();
    };
  }, [user?.id_usuario]);

  useEffect(() => {
    const userId = Number(user?.id_usuario);
    if (!Number.isSafeInteger(userId) || userId < 1) {
      setProfileActivity(null);
      return undefined;
    }

    let active = true;
    setProfileActivity({ loading: true });
    discenteAuthRoutes.getUserEventActivity(userId)
      .then((activity) => {
        if (active) setProfileActivity({ data: activity });
      })
      .catch((error) => {
        console.error('Não foi possível carregar a atividade do perfil.', error);
        if (active) setProfileActivity({ error: error?.message || 'Não foi possível carregar sua atividade.' });
      });

    return () => {
      active = false;
    };
  }, [user?.id_usuario, events]);

  const handleMessage = async (message) => {
    try {
      const data = typeof message === 'string' ? JSON.parse(message) : message;

      if (data.type === 'route') {
        const routes = {
          'cadastro.html': 'cadastro',
          'inicio.html': 'inicio',
          'calendario.html': 'calendario',
          'notificacoes.html': 'notificacoes',
          'criar-evento.html': 'criar-evento',
          'perfil.html': 'perfil',
          'editar-perfil.html': 'editar-perfil',
        };
        const nextRoute = routes[data.route] || 'login';
        if (nextRoute === 'login') {
          setUser(null);
          setAcademicInterests([]);
        }
        if (nextRoute === 'notificacoes' && user?.id_usuario) {
          setNotifications(await discenteAuthRoutes.getNotifications(user.id_usuario));
        }
        if (nextRoute === 'criar-evento' && user?.id_usuario) {
          setUsers(await discenteAuthRoutes.getUsers(user.id_usuario));
        }
        setRoute(nextRoute);
        return;
      }

      if (data.type === 'viewEvent') {
        const selected = await discenteAuthRoutes.getEventById(data.id_evento);
        if (!selected) throw new Error('Não foi possível localizar este evento salvo.');
        const registrations = await discenteAuthRoutes.getEventSubscribers(data.id_evento);
        setSelectedEvent({
          ...selected,
          inscricoes: registrations,
          ja_inscrito: !!user?.id_usuario && registrations.some((subscription) => Number(subscription.id_usuario) === Number(user.id_usuario)),
        });
        setRoute('visualizar-evento');
        return;
      }

      if (data.type === 'exportEventSubscriberReport') {
        if (!user?.id_usuario) throw new Error('Entre na sua conta para exportar os inscritos.');
        const subscribers = await discenteAuthRoutes.getEventSubscriberReport(data.id_evento, user.id_usuario);
        const csv = encodeCsvAsUtf16LE(createSubscriberCsv(subscribers));
        const filename = createSubscriberFilename(selectedEvent?.titulo);

        if (Platform.OS === 'web') {
          const fileUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-16le;' }));
          const link = document.createElement('a');
          link.href = fileUrl;
          link.download = filename;
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(fileUrl), 1000);
        } else {
          if (!await Sharing.isAvailableAsync()) {
            throw new Error('O compartilhamento de arquivos não está disponível neste dispositivo.');
          }
          const file = new File(Paths.cache, filename);
          await file.write(csv);
          await Sharing.shareAsync(file.uri, {
            mimeType: 'text/csv',
            dialogTitle: 'Compartilhar lista de inscritos',
          });
        }

        showAlert('Relatório gerado', `${subscribers.length} inscrito(s) incluído(s) no arquivo CSV.`);
        return;
      }

      if (data.type === 'login') {
        try {
          const usuario = await discenteAuthRoutes.loginUser(data.email, data.password);
          setUser(usuario);
          setAcademicInterests(usuario.interesses || []);
          setNotifications(await discenteAuthRoutes.getNotifications(usuario.id_usuario));
          let pushWarning = '';
          if (!getPushNotificationUnavailableReason()) {
            try {
              const pushToken = await registerForPushNotificationsAsync();
              if (pushToken) await discenteAuthRoutes.updatePushToken(usuario.id_usuario, pushToken);
            } catch (error) {
              pushWarning = `Não foi possível ativar notificações push: ${error.message}`;
            }
          }
          setRoute('inicio');
          showAlert(
            'Login realizado',
            `Bem-vindo(a), ${usuario.nome_completo}.${pushWarning ? `\n\n${pushWarning}` : ''}`,
            pushWarning ? 'warning' : 'success'
          );
        } catch (error) {
          showAlert('Erro ao entrar', error.message, 'error');
        }
        return;
      }

      if (data.type === 'register') {
        let pushToken = null;
        let pushError = null;
        if (!getPushNotificationUnavailableReason()) {
          try {
            pushToken = await registerForPushNotificationsAsync();
          } catch (error) {
            pushError = error;
          }
        }

        const usuario = await discenteAuthRoutes.registerUser({
          nome_completo: data.name,
          email_institucional: data.email,
          matricula: data.matricula,
          senha: data.password,
          tipo_usuario: data.role,
          curso: data.curso,
          CNDB: data.CNDB,
          cpf: data.cpf,
          expo_push_token: pushToken,
        });

        setRoute('login');
        const pushStatus = pushError
          ? `\n\nNão foi possível ativar notificações push: ${pushError.message}`
          : pushToken
            ? '\n\nNotificações push ativadas neste dispositivo.'
            : getPushNotificationUnavailableReason()
              ? ''
              : '\n\nVocê poderá ativar notificações push em uma development build instalada em um dispositivo compatível.';
        showAlert(
          'Cadastro realizado',
          `${usuario.tipo_usuario} cadastrado: ${usuario.nome_completo}${pushStatus}`,
          pushError || (!pushToken && !getPushNotificationUnavailableReason()) ? 'warning' : 'success'
        );
        return;
      }

      if (data.type === 'createEvent') {
        if (!user?.id_usuario) throw new Error('Entre na sua conta para publicar um evento.');
        const createdEvent = await discenteAuthRoutes.createEvent({ ...data, organizerId: user.id_usuario });
        const recipientIds = Array.isArray(data.notifyUserIds) ? data.notifyUserIds : [];
        if (recipientIds.length) {
          try {
            await discenteAuthRoutes.sendEventPushNotifications(recipientIds, createdEvent);
          } catch (error) {
            console.error('Não foi possível enviar notificações push sobre o evento.', error);
          }
        }
        setEvents(await discenteAuthRoutes.getEvents());
        setNotifications(await discenteAuthRoutes.getNotifications(user.id_usuario));
        setRoute('inicio');
        const publishMessage = createdEvent.status === 'Confirmado'
            ? 'O evento foi salvo e confirmado automaticamente.'
            : 'O evento foi salvo e está aguardando confirmação.';
        showAlert('Evento publicado', publishMessage, createdEvent.status === 'Confirmado' ? 'success' : 'warning');
        return;
      }

      if (data.type === 'eventAction') {
        if (!user?.id_usuario) throw new Error('Entre na sua conta para alterar um evento.');
        const updatedEvent = await discenteAuthRoutes.updateEventStatus(
          data.id_evento,
          user.id_usuario,
          data.action,
          data
        );
        const refreshedEvents = await discenteAuthRoutes.getEvents();
        const refreshedEvent = refreshedEvents.find((event) => Number(event.id_evento) === Number(data.id_evento));
        setEvents(refreshedEvents);
        setNotifications(await discenteAuthRoutes.getNotifications(user.id_usuario));
        setSelectedEvent(refreshedEvent || updatedEvent);
        showAlert(
          data.action === 'cancel' ? 'Evento cancelado' : 'Evento remarcado',
          data.action === 'cancel'
            ? 'O evento foi cancelado e uma notificação foi criada.'
            : 'A nova data foi salva e uma notificação foi criada.'
        );
        return;
      }

      if (data.type === 'subscribeEvent') {
        if (!user?.id_usuario) throw new Error('Entre na sua conta para se inscrever.');
        const updatedEvent = await discenteAuthRoutes.subscribeToEvent({
          id_evento: data.id_evento,
          id_usuario: user.id_usuario,
          tipo_inscricao: data.tipo_inscricao || 'Participante',
          justificativa_contribuicao: data.justificativa_contribuicao || '',
        });
        const refreshedEvents = await discenteAuthRoutes.getEvents();
        setEvents(refreshedEvents);
        setNotifications(await discenteAuthRoutes.getNotifications(user.id_usuario));
        setSelectedEvent({
          ...updatedEvent,
          inscricoes: await discenteAuthRoutes.getEventSubscribers(data.id_evento),
          ja_inscrito: true,
        });
        setRoute('visualizar-evento');
        showAlert('Inscrição confirmada', 'Sua inscrição foi registrada com sucesso.');
        return;
      }

      if (data.type === 'joinEventWaitlist') {
        if (!user?.id_usuario) throw new Error('Entre na sua conta para entrar na lista de espera.');
        const updatedEvent = await discenteAuthRoutes.joinEventWaitlist({
          ...data,
          id_usuario: user.id_usuario,
        });
        setEvents(await discenteAuthRoutes.getEvents());
        setNotifications(await discenteAuthRoutes.getNotifications(user.id_usuario));
        setSelectedEvent(updatedEvent);
        setRoute('visualizar-evento');
        const entry = updatedEvent.lista_espera.find(
          (item) => Number(item.id_usuario) === Number(user.id_usuario)
        );
        if (!entry) throw new Error('Não foi possível confirmar sua posição na lista de espera.');
        showAlert(
          'Você entrou na lista de espera',
          `Sua posição é ${entry.posicao}. Você será inscrito automaticamente se uma vaga for liberada.`
        );
        return;
      }

      if (data.type === 'leaveEventWaitlist') {
        if (!user?.id_usuario) throw new Error('Entre na sua conta para alterar sua lista de espera.');
        const updatedEvent = await discenteAuthRoutes.leaveEventWaitlist({
          ...data,
          id_usuario: user.id_usuario,
        });
        setEvents(await discenteAuthRoutes.getEvents());
        setNotifications(await discenteAuthRoutes.getNotifications(user.id_usuario));
        setSelectedEvent(updatedEvent);
        setRoute('visualizar-evento');
        showAlert('Lista de espera atualizada', 'Você saiu da lista de espera deste evento.');
        return;
      }

      if (data.type === 'cancelEventRegistration') {
        if (!user?.id_usuario) throw new Error('Entre na sua conta para cancelar sua inscrição.');
        const updatedEvent = await discenteAuthRoutes.cancelEventRegistration({
          ...data,
          id_usuario: user.id_usuario,
        });
        setEvents((current) => current.map((event) => (
          Number(event.id_evento) === Number(updatedEvent.id_evento)
            ? { ...event, ...updatedEvent }
            : event
        )));
        setSelectedEvent(updatedEvent);
        setRoute('visualizar-evento');
        const notificationWarning = updatedEvent.notificationError
          ? ` Houve uma falha ao enviar as notificações: ${updatedEvent.notificationError}`
          : '';
        showAlert(
          notificationWarning ? 'Inscrição cancelada com aviso' : 'Inscrição cancelada',
          `${updatedEvent.status === 'Confirmado'
            ? 'Sua inscrição foi cancelada. Se havia alguém na lista de espera, a próxima pessoa foi inscrita automaticamente.'
            : 'Sua inscrição foi cancelada.'}${notificationWarning}`,
          notificationWarning ? 'warning' : 'success'
        );
        return;
      }

      if (data.type === 'confirmEvent') {
        if (!user?.id_usuario) throw new Error('Entre na sua conta para confirmar um evento.');
        const updatedEvent = await discenteAuthRoutes.confirmEvent(data.id_evento, user.id_usuario);
        const refreshedEvents = await discenteAuthRoutes.getEvents();
        const refreshedEvent = refreshedEvents.find((event) => Number(event.id_evento) === Number(data.id_evento));
        setEvents(refreshedEvents);
        setNotifications(await discenteAuthRoutes.getNotifications(user.id_usuario));
        setSelectedEvent(refreshedEvent || updatedEvent);
        showAlert('Evento confirmado', 'O organizador foi notificado sobre a confirmação.');
        return;
      }

      if (data.type === 'rejectEvent') {
        if (!user?.id_usuario) throw new Error('Entre na sua conta para recusar um evento.');
        const updatedEvent = await discenteAuthRoutes.rejectEvent(
          data.id_evento,
          user.id_usuario,
          data.justification
        );
        const refreshedEvents = await discenteAuthRoutes.getEvents();
        const refreshedEvent = refreshedEvents.find((event) => Number(event.id_evento) === Number(data.id_evento));
        setEvents(refreshedEvents);
        setNotifications(await discenteAuthRoutes.getNotifications(user.id_usuario));
        setSelectedEvent(refreshedEvent || updatedEvent);
        showAlert('Evento recusado', 'O organizador foi notificado e a justificativa foi registrada.');
        return;
      }

      if (data.type === 'markNotificationAsRead') {
        if (!user?.id_usuario) throw new Error('Usuário não autenticado.');
        await discenteAuthRoutes.markNotificationAsRead(data.id_notificacao, user.id_usuario);
        setNotifications(await discenteAuthRoutes.getNotifications(user.id_usuario));
        return;
      }

      if (data.type === 'markAllNotificationsAsRead') {
        if (!user?.id_usuario) throw new Error('Usuário não autenticado.');
        await discenteAuthRoutes.markAllNotificationsAsRead(user.id_usuario);
        setNotifications(await discenteAuthRoutes.getNotifications(user.id_usuario));
        return;
      }

      if (data.type === 'updateInterests') {
        if (!user?.id_usuario) throw new Error('Usuário não autenticado.');
        setAcademicInterests(
          await discenteAuthRoutes.updateUserInterests(user.id_usuario, data.interests)
        );
      }

      if (data.type === 'updateProfile') {
        if (!user?.id_usuario) throw new Error('Usuário não autenticado.');
        const updatedUser = await discenteAuthRoutes.updateUserProfile(user.id_usuario, data);
        setUser(updatedUser);
        setAcademicInterests(updatedUser.interesses || academicInterests);
        setRoute('perfil');
        showAlert('Perfil atualizado', 'Suas informações foram salvas com sucesso.');
      }
    } catch (error) {
      showAlert('Não foi possível concluir', error.message, 'error');
    }
  };

  return (
    <View style={styles.container}>
      <HtmlRoute route={route} user={user} interests={academicInterests} users={users} events={events} profileActivity={profileActivity} notifications={notifications} selectedEvent={selectedEvent} onMessage={handleMessage} />
      <Modal
        visible={!!alertDialog}
        transparent
        animationType="fade"
        onRequestClose={() => setAlertDialog(null)}
      >
        <Pressable
          style={styles.alertBackdrop}
          onPress={() => setAlertDialog(null)}
          accessibilityRole="button"
          accessibilityLabel="Fechar aviso"
        >
          <Pressable
            style={styles.alertCard}
            onPress={(event) => event.stopPropagation?.()}
          >
            <View
              style={[
                styles.alertIcon,
                alertDialog?.type === 'error'
                  ? styles.alertIconError
                  : alertDialog?.type === 'warning'
                    ? styles.alertIconWarning
                    : styles.alertIconSuccess,
              ]}
            >
              <Text style={styles.alertIconText}>
                {alertDialog?.type === 'error' ? '×' : alertDialog?.type === 'warning' ? '!' : '✓'}
              </Text>
            </View>
            <Text style={styles.alertTitle}>{alertDialog?.title}</Text>
            <Text style={styles.alertMessage}>{alertDialog?.message}</Text>
            <Pressable
              style={({ pressed }) => [
                styles.alertButton,
                alertDialog?.type === 'error'
                  ? styles.alertButtonError
                  : alertDialog?.type === 'warning'
                    ? styles.alertButtonWarning
                    : styles.alertButtonSuccess,
                pressed && styles.alertButtonPressed,
              ]}
              onPress={() => setAlertDialog(null)}
              accessibilityRole="button"
              accessibilityLabel="OK"
            >
              <Text style={styles.alertButtonText}>OK</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  alertBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
  },
  alertCard: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    borderRadius: 18,
    backgroundColor: '#ffffff',
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 20,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.24,
    shadowRadius: 24,
    elevation: 12,
  },
  alertIcon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    marginBottom: 16,
  },
  alertIconSuccess: {
    backgroundColor: '#16a34a',
  },
  alertIconError: {
    backgroundColor: '#dc2626',
  },
  alertIconWarning: {
    backgroundColor: '#f59e0b',
  },
  alertIconText: {
    color: '#ffffff',
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '800',
  },
  alertTitle: {
    color: '#182033',
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
  },
  alertMessage: {
    color: '#64748b',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 22,
  },
  alertButton: {
    width: '100%',
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  alertButtonSuccess: {
    backgroundColor: '#16a34a',
  },
  alertButtonError: {
    backgroundColor: '#dc2626',
  },
  alertButtonWarning: {
    backgroundColor: '#f59e0b',
  },
  alertButtonPressed: {
    opacity: 0.82,
  },
  alertButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
  },
});
