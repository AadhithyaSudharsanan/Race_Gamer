import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { DataConnection } from 'peerjs';
import {
  CloudSignalingStatus,
  EnvironmentPresetId,
  LobbyPlayer,
  MultiplayerRole,
  MultiplayerStatus,
  NetworkRacerState,
  SyncedAiSnapshot,
} from '../types/game';

const ROOM_PREFIX = 'apex-racer-room-';
const BC_CHANNEL_NAME = 'apex-racer-mp';
const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const MAX_HUMAN_PLAYERS = 4;

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

// Default free OpenRelay TURN servers (UDP + TCP/443 + TLS/443 fallback).
// Easily swap to a dedicated Metered or Cloudflare TURN provider by setting
// VITE_ICE_SERVERS_JSON or VITE_TURN_URLS / VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL.
const DEFAULT_TURN_SERVERS: RTCIceServer[] = [
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp',
      'turns:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

function buildIceServers(): RTCIceServer[] {
  const customJson = import.meta.env.VITE_ICE_SERVERS_JSON as string | undefined;
  if (customJson && customJson.trim()) {
    try {
      const parsed = JSON.parse(customJson);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return [...DEFAULT_STUN_SERVERS, ...parsed];
      }
    } catch (e) {
      console.warn('[APEX-MP] Invalid VITE_ICE_SERVERS_JSON; using default ICE servers:', e);
    }
  }

  const customTurnUrls = import.meta.env.VITE_TURN_URLS as string | undefined;
  if (customTurnUrls && customTurnUrls.trim()) {
    const urls = customTurnUrls
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      const dedicatedTurn: RTCIceServer = {
        urls,
        username: (import.meta.env.VITE_TURN_USERNAME as string | undefined) || undefined,
        credential: (import.meta.env.VITE_TURN_CREDENTIAL as string | undefined) || undefined,
      };
      return [...DEFAULT_STUN_SERVERS, dedicatedTurn, ...DEFAULT_TURN_SERVERS];
    }
  }

  return [...DEFAULT_STUN_SERVERS, ...DEFAULT_TURN_SERVERS];
}

const PEER_OPTIONS = {
  debug: 2,
  config: {
    iceServers: buildIceServers(),
    iceCandidatePoolSize: 4,
  },
};

const attachedPcs = new WeakSet<RTCPeerConnection>();

function attachPeerConnectionDiagnostics(
  conn: DataConnection,
  label: string,
  onIceFailure?: (reason: string) => void
) {
  let lastCandidateError = '';

  const bindPc = () => {
    const pc = conn.peerConnection as RTCPeerConnection | undefined;
    if (!pc || attachedPcs.has(pc)) return false;
    attachedPcs.add(pc);

    pc.addEventListener('iceconnectionstatechange', () => {
      console.info(`[APEX-MP][${label}] ICE connectionState: ${pc.iceConnectionState}`);
      if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
        const detail = lastCandidateError ? ` (${lastCandidateError})` : '';
        const msg = `ICE ${pc.iceConnectionState}${detail}`;
        console.error(`[APEX-MP][${label}] WebRTC failure: ${msg}`);
        if (pc.iceConnectionState === 'failed') {
          onIceFailure?.(msg);
        }
      }
    });

    pc.addEventListener('connectionstatechange', () => {
      console.info(`[APEX-MP][${label}] RTCPeerConnection state: ${pc.connectionState}`);
      if (pc.connectionState === 'failed') {
        const detail = lastCandidateError ? ` (${lastCandidateError})` : '';
        const msg = `PeerConnection failed${detail}`;
        console.error(`[APEX-MP][${label}] ${msg}`);
        onIceFailure?.(msg);
      }
    });

    pc.addEventListener('icecandidateerror', (ev: Event) => {
      const iceEv = ev as RTCPeerConnectionIceErrorEvent;
      lastCandidateError = `code ${iceEv.errorCode} at ${iceEv.url || 'ice'}: ${iceEv.errorText || 'error'}`;
      console.warn(
        `[APEX-MP][${label}] ICE candidate error (${iceEv.errorCode}) on ${iceEv.url}: ${iceEv.errorText}`
      );
    });

    return true;
  };

  conn.on('iceStateChanged', (state) => {
    console.info(`[APEX-MP][${label}] PeerJS iceStateChanged: ${state}`);
    bindPc();
    if (state === 'failed') {
      const detail = lastCandidateError ? ` (${lastCandidateError})` : '';
      onIceFailure?.(`WebRTC ICE failed${detail}`);
    }
  });

  if (!bindPc()) {
    window.setTimeout(() => {
      bindPc();
    }, 80);
  }
}

const MAX_JOIN_RETRIES = 3;

function generateRoomShortCode(): string {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

export function normalizeRoomCode(input: string): string {
  // Trim, uppercase, keep alphanumeric/hyphen, and strip any duplicate APEX- prefixes
  return input
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/^(APEX-)+/g, '')
    .replace(/-/g, '');
}

export function formatDisplayRoomCode(shortCode: string): string {
  return shortCode ? `APEX-${shortCode}` : '';
}

export interface RaceLaunchPayload {
  runId: number;
  levelId: number;
  envPreset: EnvironmentPresetId;
  fillWithAi: boolean;
  players: LobbyPlayer[];
  launchLocalTimeMs: number;
}

type ClientToHostMessage =
  | {
      type: 'hello';
      name: string;
      vehicleId: string;
      paintId: string;
      liveryColor: string;
      clientSentAtMs: number;
    }
  | {
      type: 'update_loadout';
      name: string;
      vehicleId: string;
      paintId: string;
      liveryColor: string;
    }
  | {
      type: 'player_state';
      state: NetworkRacerState;
    }
  | {
      type: 'leave';
    };

type HostToClientMessage =
  | {
      type: 'welcome';
      assignedId: string;
      hostSentAtMs: number;
      clientSentAtMs: number;
      roomCode: string;
      levelId: number;
      envPreset: EnvironmentPresetId;
      fillWithAi: boolean;
      players: LobbyPlayer[];
    }
  | {
      type: 'room_full';
    }
  | {
      type: 'lobby_state';
      levelId: number;
      envPreset: EnvironmentPresetId;
      fillWithAi: boolean;
      players: LobbyPlayer[];
    }
  | {
      type: 'start_race';
      runId: number;
      levelId: number;
      envPreset: EnvironmentPresetId;
      fillWithAi: boolean;
      players: LobbyPlayer[];
      countdownMs: number;
      hostLaunchEpochMs: number;
    }
  | {
      type: 'world_state';
      hostSentAtMs: number;
      racers: Record<string, NetworkRacerState>;
      aiStates: SyncedAiSnapshot[];
    }
  | {
      type: 'return_to_lobby';
    };

interface BroadcastEnvelope {
  room: string; // normalized short code
  from: string; // tab sender id
  to: string; // '*' | 'host' | target tab id
  direction: 'c2h' | 'h2c';
  payload: ClientToHostMessage | HostToClientMessage;
}

export interface LocalLoadoutInput {
  name: string;
  vehicleId: string;
  paintId: string;
  liveryColor: string;
}

export function useMultiplayer(
  localLoadout: LocalLoadoutInput,
  selectedLevelId: number,
  envPreset: EnvironmentPresetId
) {
  const [role, setRole] = useState<MultiplayerRole>('none');
  const [status, setStatus] = useState<MultiplayerStatus>('idle');
  const [cloudStatus, setCloudStatus] = useState<CloudSignalingStatus>('idle');
  const [cloudNote, setCloudNote] = useState<string | null>(null);
  const [roomCode, setRoomCode] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [players, setPlayers] = useState<LobbyPlayer[]>([]);
  const [localPlayerId, setLocalPlayerId] = useState<string>('host');
  const [fillWithAi, setFillWithAi] = useState<boolean>(true);
  const [roomLevelId, setRoomLevelId] = useState<number>(selectedLevelId);
  const [roomEnvPreset, setRoomEnvPreset] = useState<EnvironmentPresetId>(envPreset);
  const [raceLaunch, setRaceLaunch] = useState<RaceLaunchPayload | null>(null);
  const [lobbyReturnSignal, setLobbyReturnSignal] = useState(0);

  const tabIdRef = useRef<string>(`tab-${Math.random().toString(36).slice(2, 10)}`);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const activeShortCodeRef = useRef<string>('');
  const peerRef = useRef<Peer | null>(null);
  const hostConnRef = useRef<DataConnection | null>(null); // peer -> host PeerJS conn
  const peerTransportRef = useRef<'none' | 'bc' | 'peerjs'>('none');
  const clientConnsRef = useRef<Map<string, DataConnection>>(new Map()); // PeerJS playerId -> conn
  const bcClientsRef = useRef<Set<string>>(new Set()); // BroadcastChannel tabIds joined as players
  const peerPlayersRef = useRef<LobbyPlayer[]>([]);
  const roleRef = useRef<MultiplayerRole>('none');
  const localIdRef = useRef<string>('host');
  const fillWithAiRef = useRef<boolean>(true);
  const levelIdRef = useRef<number>(selectedLevelId);
  const envPresetRef = useRef<EnvironmentPresetId>(envPreset);
  const loadoutRef = useRef<LocalLoadoutInput>(localLoadout);
  const clockOffsetMsRef = useRef<number>(0);
  const raceRunCounterRef = useRef<number>(0);
  const lastBroadcastMsRef = useRef<number>(0);
  const timersRef = useRef<number[]>([]);

  // High-frequency telemetry refs read directly in RaceScene useFrame
  const remoteRacersRef = useRef<Record<string, NetworkRacerState>>({});
  const remoteLastSeenRef = useRef<Record<string, number>>({});
  const hostRacersMapRef = useRef<Record<string, NetworkRacerState>>({});
  const syncedAiStatesRef = useRef<SyncedAiSnapshot[]>([]);

  roleRef.current = role;
  loadoutRef.current = localLoadout;
  fillWithAiRef.current = fillWithAi;

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  }, []);

  const resetNetworkRefs = useCallback(() => {
    remoteRacersRef.current = {};
    remoteLastSeenRef.current = {};
    hostRacersMapRef.current = {};
    syncedAiStatesRef.current = [];
  }, []);

  const closeBroadcast = useCallback(() => {
    if (bcRef.current) {
      try {
        bcRef.current.close();
      } catch {
        // ignore
      }
      bcRef.current = null;
    }
    bcClientsRef.current.clear();
  }, []);

  const cleanupPeer = useCallback(() => {
    clearTimers();

    if (peerTransportRef.current === 'bc' && bcRef.current && activeShortCodeRef.current) {
      try {
        bcRef.current.postMessage({
          room: activeShortCodeRef.current,
          from: tabIdRef.current,
          to: 'host',
          direction: 'c2h',
          payload: { type: 'leave' },
        } satisfies BroadcastEnvelope);
      } catch {
        // ignore
      }
    }

    if (hostConnRef.current) {
      try {
        if (hostConnRef.current.open) {
          hostConnRef.current.send({ type: 'leave' } satisfies ClientToHostMessage);
        }
        hostConnRef.current.close();
      } catch {
        // ignore
      }
      hostConnRef.current = null;
    }

    for (const conn of clientConnsRef.current.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    clientConnsRef.current.clear();

    if (peerRef.current) {
      try {
        peerRef.current.destroy();
      } catch {
        // ignore
      }
      peerRef.current = null;
    }

    closeBroadcast();
    activeShortCodeRef.current = '';
    peerTransportRef.current = 'none';
    peerPlayersRef.current = [];
    resetNetworkRefs();
  }, [clearTimers, closeBroadcast, resetNetworkRefs]);

  useEffect(() => {
    const onBeforeUnload = () => {
      cleanupPeer();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      cleanupPeer();
    };
  }, [cleanupPeer]);

  const reassignGridSlots = (list: LobbyPlayer[]): LobbyPlayer[] =>
    list.map((p, idx) => ({ ...p, gridSlot: idx }));

  // Host sends a message to either all connected clients (PeerJS + BroadcastChannel) or one target
  const sendFromHost = useCallback((msg: HostToClientMessage, targetId = '*') => {
    if (targetId === '*') {
      for (const conn of clientConnsRef.current.values()) {
        if (conn.open) {
          try {
            conn.send(msg);
          } catch {
            // ignore
          }
        }
      }
    } else {
      const conn = clientConnsRef.current.get(targetId);
      if (conn?.open) {
        try {
          conn.send(msg);
        } catch {
          // ignore
        }
      }
    }

    if (bcRef.current && activeShortCodeRef.current && (targetId === '*' || bcClientsRef.current.has(targetId))) {
      try {
        bcRef.current.postMessage({
          room: activeShortCodeRef.current,
          from: 'host',
          to: targetId,
          direction: 'h2c',
          payload: msg,
        } satisfies BroadcastEnvelope);
      } catch {
        // ignore
      }
    }
  }, []);

  const syncHostLobbyState = useCallback(
    (nextPlayers: LobbyPlayer[], nextLevelId: number, nextEnv: EnvironmentPresetId, nextAi: boolean) => {
      const slotted = reassignGridSlots(nextPlayers);
      peerPlayersRef.current = slotted;
      setPlayers(slotted);
      sendFromHost({
        type: 'lobby_state',
        levelId: nextLevelId,
        envPreset: nextEnv,
        fillWithAi: nextAi,
        players: slotted,
      });
    },
    [sendFromHost]
  );

  // Unified Host inbound handler for both PeerJS DataConnections and BroadcastChannel messages
  const handleClientMessageOnHost = useCallback(
    (clientId: string, msg: ClientToHostMessage, viaBc: boolean) => {
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'hello') {
        const alreadyExists = peerPlayersRef.current.some((p) => p.playerId === clientId);
        if (!alreadyExists && peerPlayersRef.current.length >= MAX_HUMAN_PLAYERS) {
          sendFromHost({ type: 'room_full' }, clientId);
          return;
        }
        if (viaBc) bcClientsRef.current.add(clientId);

        const joinedPlayer: LobbyPlayer = {
          playerId: clientId,
          name: msg.name.trim() || `Racer ${peerPlayersRef.current.length + 1}`,
          vehicleId: msg.vehicleId,
          paintId: msg.paintId,
          liveryColor: msg.liveryColor,
          isHost: false,
          gridSlot: peerPlayersRef.current.length,
        };

        const nextList = alreadyExists
          ? reassignGridSlots(
              peerPlayersRef.current.map((p) => (p.playerId === clientId ? joinedPlayer : p))
            )
          : reassignGridSlots([...peerPlayersRef.current, joinedPlayer]);

        peerPlayersRef.current = nextList;
        setPlayers(nextList);

        const displayCode = formatDisplayRoomCode(activeShortCodeRef.current);
        sendFromHost(
          {
            type: 'welcome',
            assignedId: clientId,
            hostSentAtMs: Date.now(),
            clientSentAtMs: msg.clientSentAtMs,
            roomCode: displayCode,
            levelId: levelIdRef.current,
            envPreset: envPresetRef.current,
            fillWithAi: fillWithAiRef.current,
            players: nextList,
          },
          clientId
        );

        sendFromHost({
          type: 'lobby_state',
          levelId: levelIdRef.current,
          envPreset: envPresetRef.current,
          fillWithAi: fillWithAiRef.current,
          players: nextList,
        });
      } else if (msg.type === 'update_loadout') {
        const nextList = peerPlayersRef.current.map((p) =>
          p.playerId === clientId
            ? {
                ...p,
                name: msg.name.trim() || p.name,
                vehicleId: msg.vehicleId,
                paintId: msg.paintId,
                liveryColor: msg.liveryColor,
              }
            : p
        );
        syncHostLobbyState(nextList, levelIdRef.current, envPresetRef.current, fillWithAiRef.current);
      } else if (msg.type === 'player_state') {
        const state: NetworkRacerState = { ...msg.state, playerId: clientId };
        remoteRacersRef.current[clientId] = state;
        hostRacersMapRef.current[clientId] = state;
        remoteLastSeenRef.current[clientId] = performance.now();
      } else if (msg.type === 'leave') {
        clientConnsRef.current.delete(clientId);
        bcClientsRef.current.delete(clientId);
        delete remoteRacersRef.current[clientId];
        delete hostRacersMapRef.current[clientId];
        delete remoteLastSeenRef.current[clientId];
        const remaining = peerPlayersRef.current.filter((p) => p.playerId !== clientId);
        syncHostLobbyState(remaining, levelIdRef.current, envPresetRef.current, fillWithAiRef.current);
      }
    },
    [sendFromHost, syncHostLobbyState]
  );

  // Unified Peer inbound handler
  const handleHostMessageOnPeer = useCallback(
    (msg: HostToClientMessage, source: 'bc' | 'peerjs') => {
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'room_full') {
        setStatus('error');
        setError('Room is full (maximum 4 racers).');
        cleanupPeer();
        setRole('none');
        return;
      }

      if (msg.type === 'welcome') {
        // Lock onto first transport that answers cleanly
        if (peerTransportRef.current === 'none') {
          peerTransportRef.current = source;
        } else if (peerTransportRef.current !== source) {
          return;
        }
        clearTimers();

        if (source === 'bc' && hostConnRef.current) {
          try {
            hostConnRef.current.close();
          } catch {
            // ignore
          }
          hostConnRef.current = null;
          if (peerRef.current) {
            try {
              peerRef.current.destroy();
            } catch {
              // ignore
            }
            peerRef.current = null;
          }
          setCloudStatus('local-only');
          setCloudNote('Connected instantly via Same-PC Browser Channel');
        } else {
          setCloudStatus('ready');
          setCloudNote(null);
        }

        const nowMs = Date.now();
        const rtt = Math.max(0, nowMs - msg.clientSentAtMs);
        clockOffsetMsRef.current = msg.hostSentAtMs + rtt * 0.5 - nowMs;
        localIdRef.current = msg.assignedId;
        setLocalPlayerId(msg.assignedId);
        setRoomCode(msg.roomCode);
        setRoomLevelId(msg.levelId);
        setRoomEnvPreset(msg.envPreset);
        setFillWithAi(msg.fillWithAi);
        peerPlayersRef.current = msg.players;
        setPlayers(msg.players);
        setStatus('connected');
        setError(null);
        return;
      }

      if (peerTransportRef.current !== source) return;

      if (msg.type === 'lobby_state') {
        setRoomLevelId(msg.levelId);
        setRoomEnvPreset(msg.envPreset);
        setFillWithAi(msg.fillWithAi);
        peerPlayersRef.current = msg.players;
        setPlayers(msg.players);
      } else if (msg.type === 'start_race') {
        const estHostNow = Date.now() + clockOffsetMsRef.current;
        const remainingMs = Math.min(4500, Math.max(1500, msg.hostLaunchEpochMs - estHostNow));
        resetNetworkRefs();
        setRoomLevelId(msg.levelId);
        setRoomEnvPreset(msg.envPreset);
        setFillWithAi(msg.fillWithAi);
        peerPlayersRef.current = msg.players;
        setPlayers(msg.players);
        setStatus('racing');
        setRaceLaunch({
          runId: msg.runId,
          levelId: msg.levelId,
          envPreset: msg.envPreset,
          fillWithAi: msg.fillWithAi,
          players: msg.players,
          launchLocalTimeMs: performance.now() + remainingMs,
        });
      } else if (msg.type === 'world_state') {
        const myId = localIdRef.current;
        const nextRemote: Record<string, NetworkRacerState> = {};
        const nowPerf = performance.now();
        for (const [pid, st] of Object.entries(msg.racers)) {
          if (pid !== myId) {
            nextRemote[pid] = st;
            remoteLastSeenRef.current[pid] = nowPerf;
          }
        }
        remoteRacersRef.current = nextRemote;
        syncedAiStatesRef.current = msg.aiStates;
      } else if (msg.type === 'return_to_lobby') {
        setStatus('connected');
        setRaceLaunch(null);
        resetNetworkRefs();
        setLobbyReturnSignal((n) => n + 1);
      }
    },
    [cleanupPeer, clearTimers, resetNetworkRefs]
  );

  const sendFromPeer = useCallback((msg: ClientToHostMessage) => {
    if (peerTransportRef.current === 'bc' && bcRef.current && activeShortCodeRef.current) {
      try {
        bcRef.current.postMessage({
          room: activeShortCodeRef.current,
          from: tabIdRef.current,
          to: 'host',
          direction: 'c2h',
          payload: msg,
        } satisfies BroadcastEnvelope);
      } catch {
        // ignore
      }
    } else if (peerTransportRef.current === 'peerjs' && hostConnRef.current?.open) {
      try {
        hostConnRef.current.send(msg);
      } catch {
        // ignore
      }
    }
  }, []);

  // Keep host/peer loadout, circuit & weather synced in real time
  useEffect(() => {
    levelIdRef.current = selectedLevelId;
    envPresetRef.current = envPreset;
    if (roleRef.current === 'host') {
      setRoomLevelId(selectedLevelId);
      setRoomEnvPreset(envPreset);
      const updated = peerPlayersRef.current.map((p) =>
        p.playerId === 'host'
          ? {
              ...p,
              name: localLoadout.name,
              vehicleId: localLoadout.vehicleId,
              paintId: localLoadout.paintId,
              liveryColor: localLoadout.liveryColor,
            }
          : p
      );
      syncHostLobbyState(updated, selectedLevelId, envPreset, fillWithAiRef.current);
    } else if (roleRef.current === 'peer' && peerTransportRef.current !== 'none') {
      sendFromPeer({
        type: 'update_loadout',
        name: localLoadout.name,
        vehicleId: localLoadout.vehicleId,
        paintId: localLoadout.paintId,
        liveryColor: localLoadout.liveryColor,
      });
    }
  }, [
    localLoadout.name,
    localLoadout.vehicleId,
    localLoadout.paintId,
    localLoadout.liveryColor,
    selectedLevelId,
    envPreset,
    syncHostLobbyState,
    sendFromPeer,
  ]);

  const hostRoom = useCallback(
    (retryAttempt = 0) => {
      cleanupPeer();
      setError(null);
      setCloudNote(null);
      setCloudStatus('registering');
      setStatus('connecting');
      setRole('host');
      setRoomCode('');
      localIdRef.current = 'host';
      setLocalPlayerId('host');
      setRaceLaunch(null);

      const shortCode = generateRoomShortCode();
      const displayCode = formatDisplayRoomCode(shortCode);
      const peerId = `${ROOM_PREFIX}${shortCode}`;
      activeShortCodeRef.current = shortCode;

      // Immediately place Host as P1 in STARTING GRID (1/4)
      const hostEntry: LobbyPlayer = {
        playerId: 'host',
        name: loadoutRef.current.name,
        vehicleId: loadoutRef.current.vehicleId,
        paintId: loadoutRef.current.paintId,
        liveryColor: loadoutRef.current.liveryColor,
        isHost: true,
        gridSlot: 0,
      };
      peerPlayersRef.current = [hostEntry];
      setPlayers([hostEntry]);
      setRoomLevelId(levelIdRef.current);
      setRoomEnvPreset(envPresetRef.current);

      // Setup BroadcastChannel so same-PC browser tabs connect in <10ms
      let bcOpened = false;
      const activateHostBroadcast = () => {
        if (bcOpened) return;
        bcOpened = true;
        if (typeof BroadcastChannel !== 'undefined') {
          const bc = new BroadcastChannel(BC_CHANNEL_NAME);
          bc.onmessage = (ev: MessageEvent<BroadcastEnvelope>) => {
            const env = ev.data;
            if (!env || env.room !== shortCode || env.direction !== 'c2h') return;
            handleClientMessageOnHost(env.from, env.payload as ClientToHostMessage, true);
          };
          bcRef.current = bc;
        }
      };

      const peer = new Peer(peerId, PEER_OPTIONS);
      peerRef.current = peer;

      // If PeerJS cloud signaling doesn't respond within 6s, keep host live in Local Tab mode
      const cloudTimeout = window.setTimeout(() => {
        if (peerRef.current !== peer) return;
        activateHostBroadcast();
        setRoomCode(displayCode);
        setStatus('hosting');
        setCloudStatus((prev) => (prev === 'ready' ? 'ready' : 'local-only'));
        setCloudNote((prev) =>
          prev ?? 'PeerJS cloud slow/offline — Same-PC Tab multiplayer is LIVE'
        );
      }, 6000);
      timersRef.current.push(cloudTimeout);

      peer.on('open', (openedId) => {
        console.info('[APEX-MP] Host peer registered:', openedId);
        window.clearTimeout(cloudTimeout);
        activateHostBroadcast();
        setRoomCode(displayCode);
        setStatus('hosting');
        setCloudStatus('ready');
        setCloudNote(null);
        setError(null);
      });

      peer.on('disconnected', () => {
        console.warn('[APEX-MP] Host signaling disconnected, reconnecting...');
        if (!peer.destroyed) {
          try {
            peer.reconnect();
          } catch {
            // ignore
          }
        }
      });

      peer.on('connection', (conn) => {
        // Never call peer.connect() back to guest UUID; reuse incoming conn once open
        const tempId = conn.peer ? `pjs-${conn.peer.slice(-6)}` : `pjs-${Math.random().toString(36).slice(2, 8)}`;
        attachPeerConnectionDiagnostics(conn, `Host<-${tempId}`);

        const onPeerDisconnect = () => {
          if (clientConnsRef.current.get(tempId) !== conn) return;
          handleClientMessageOnHost(tempId, { type: 'leave' }, false);
        };

        conn.on('open', () => {
          console.info('[APEX-MP] Guest DataConnection opened on Host:', tempId);
          clientConnsRef.current.set(tempId, conn);
        });

        conn.on('data', (raw) => {
          if (clientConnsRef.current.get(tempId) !== conn) {
            clientConnsRef.current.set(tempId, conn);
          }
          handleClientMessageOnHost(tempId, raw as ClientToHostMessage, false);
        });

        conn.on('close', onPeerDisconnect);
        conn.on('error', (connErr) => {
          console.warn('[APEX-MP] Guest DataConnection error:', tempId, connErr);
          onPeerDisconnect();
        });
      });

      peer.on('error', (err: { type?: string; message?: string }) => {
        if (err?.type === 'unavailable-id' && retryAttempt < 3) {
          hostRoom(retryAttempt + 1);
          return;
        }
        // Ignore transient per-guest WebRTC/peer errors so an active room stays LIVE & READY
        if (err?.type === 'peer-unavailable' || err?.type === 'webrtc') {
          console.warn('[APEX-MP] Non-fatal Host peer notice:', err.type, err.message);
          return;
        }
        window.clearTimeout(cloudTimeout);
        // Keep Host active via BroadcastChannel even if PeerJS cloud signaling fails!
        activateHostBroadcast();
        setRoomCode(displayCode);
        setStatus('hosting');
        setCloudStatus('local-only');
        setCloudNote(
          `Cloud signaling unavailable (${err?.type || 'offline'}) — Same-PC Tab mode active`
        );
      });
    },
    [cleanupPeer, handleClientMessageOnHost]
  );

  const joinRoom = useCallback(
    (rawCodeInput: string) => {
      const normalized = normalizeRoomCode(rawCodeInput);
      if (normalized.length < 3) {
        setError('Enter a valid room code (e.g., APEX-7K2M).');
        return;
      }

      cleanupPeer();
      setError(null);
      setCloudNote(null);
      setCloudStatus('registering');
      setStatus('connecting');
      setRole('peer');

      const displayCode = formatDisplayRoomCode(normalized);
      setRoomCode(displayCode);
      activeShortCodeRef.current = normalized;
      setRaceLaunch(null);

      const helloPayload: ClientToHostMessage = {
        type: 'hello',
        name: loadoutRef.current.name,
        vehicleId: loadoutRef.current.vehicleId,
        paintId: loadoutRef.current.paintId,
        liveryColor: loadoutRef.current.liveryColor,
        clientSentAtMs: Date.now(),
      };

      // 1. Instant BroadcastChannel probe for same-PC browser tabs
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel(BC_CHANNEL_NAME);
        bc.onmessage = (ev: MessageEvent<BroadcastEnvelope>) => {
          const env = ev.data;
          if (!env || env.room !== normalized || env.direction !== 'h2c') return;
          if (env.to !== '*' && env.to !== tabIdRef.current) return;
          handleHostMessageOnPeer(env.payload as HostToClientMessage, 'bc');
        };
        bcRef.current = bc;

        bc.postMessage({
          room: normalized,
          from: tabIdRef.current,
          to: 'host',
          direction: 'c2h',
          payload: helloPayload,
        } satisfies BroadcastEnvelope);
      }

      // 2. Simultaneous PeerJS probe for cross-device / cross-network friends with automatic retries
      const peer = new Peer(PEER_OPTIONS);
      peerRef.current = peer;

      let signalingOpened = false;
      let sawPeerUnavailable = false;
      let sawSignalingError = false;
      let lastErrType = '';
      let lastErrMessage = '';
      let lastIceDiagnostic = '';
      let connOpened = false;
      let attemptNumber = 0;
      let retryScheduled = false;
      let attemptStallTimer: number | null = null;

      const finishWithDiagnosticError = () => {
        if (peerTransportRef.current !== 'none') return;
        clearTimers();
        if (attemptStallTimer !== null) window.clearTimeout(attemptStallTimer);
        setStatus('error');
        setCloudStatus('idle');
        setCloudNote(null);

        if (sawPeerUnavailable && !connOpened) {
          setError(
            `Room ${displayCode} was not found (${lastErrMessage || 'peer-unavailable'}). Make sure the Host shows LIVE & READY.`
          );
        } else if (sawSignalingError && !signalingOpened) {
          setError(
            `Signaling server unreachable (${lastErrType || 'network'}${lastErrMessage ? `: ${lastErrMessage}` : ''}). Check your internet or firewall.`
          );
        } else if (signalingOpened && !connOpened) {
          setError(
            `WebRTC/network connection blocked reaching ${displayCode}${lastIceDiagnostic ? `: ${lastIceDiagnostic}` : ' (NAT/VPN/UDP & TCP TURN relay failed)'}.`
          );
        } else {
          setError(
            `Could not connect to ${displayCode} (${lastIceDiagnostic || lastErrType || 'timeout'}).`
          );
        }
      };

      const scheduleRetryOrFail = (reason: string) => {
        if (peerTransportRef.current !== 'none' || retryScheduled) return;
        if (attemptNumber < MAX_JOIN_RETRIES && signalingOpened && !peer.destroyed) {
          retryScheduled = true;
          const nextAttempt = attemptNumber + 1;
          const backoffMs = 850 * attemptNumber;
          console.info(`[APEX-MP] ${reason} — retrying (${nextAttempt}/${MAX_JOIN_RETRIES}) in ${backoffMs}ms`);
          setCloudNote(`Retrying connection (${nextAttempt}/${MAX_JOIN_RETRIES})...`);
          const t = window.setTimeout(() => {
            retryScheduled = false;
            attemptPeerConnect();
          }, backoffMs);
          timersRef.current.push(t);
        } else {
          finishWithDiagnosticError();
        }
      };

      const attemptPeerConnect = () => {
        if (peerTransportRef.current !== 'none' || peer.destroyed) return;
        attemptNumber += 1;

        if (attemptStallTimer !== null) {
          window.clearTimeout(attemptStallTimer);
          attemptStallTimer = null;
        }
        if (hostConnRef.current) {
          try {
            hostConnRef.current.close();
          } catch {
            // ignore
          }
          hostConnRef.current = null;
        }

        const targetPeerId = `${ROOM_PREFIX}${normalized}`;
        console.info(`[APEX-MP] Guest connecting to ${targetPeerId} (attempt ${attemptNumber}/${MAX_JOIN_RETRIES})`);
        const conn = peer.connect(targetPeerId, { reliable: true });
        hostConnRef.current = conn;
        attachPeerConnectionDiagnostics(conn, `Guest->${normalized}#${attemptNumber}`, (iceReason) => {
          lastIceDiagnostic = iceReason;
          if (!connOpened && peerTransportRef.current === 'none') {
            scheduleRetryOrFail(`WebRTC ${iceReason}`);
          }
        });

        attemptStallTimer = window.setTimeout(() => {
          if (peerTransportRef.current !== 'none' || connOpened) return;
          scheduleRetryOrFail('Connection handshake stalled');
        }, 4200);
        timersRef.current.push(attemptStallTimer);

        conn.on('open', () => {
          connOpened = true;
          if (attemptStallTimer !== null) {
            window.clearTimeout(attemptStallTimer);
            attemptStallTimer = null;
          }
          if (peerTransportRef.current === 'bc') {
            conn.close();
            return;
          }
          console.info('[APEX-MP] DataChannel open — sending hello');
          conn.send({
            ...helloPayload,
            clientSentAtMs: Date.now(),
          } satisfies ClientToHostMessage);
        });

        conn.on('data', (raw) => {
          handleHostMessageOnPeer(raw as HostToClientMessage, 'peerjs');
        });

        conn.on('close', () => {
          if (peerTransportRef.current === 'peerjs') {
            setStatus('error');
            setError('Host closed the room.');
            resetNetworkRefs();
          }
        });

        conn.on('error', (connErr) => {
          console.warn('[APEX-MP] DataConnection error:', connErr);
          if (peerTransportRef.current === 'peerjs') {
            setStatus('error');
            setError(`Lost WebRTC connection to ${displayCode}.`);
          }
        });
      };

      // Overall safety timeout across all retries + BroadcastChannel grace
      const joinTimeout = window.setTimeout(() => {
        finishWithDiagnosticError();
      }, 15000);
      timersRef.current.push(joinTimeout);

      peer.on('open', (myPeerId) => {
        signalingOpened = true;
        console.info('[APEX-MP] Guest peer ready:', myPeerId);
        if (peerTransportRef.current === 'bc') return;
        attemptPeerConnect();
      });

      peer.on('error', (err: { type?: string; message?: string }) => {
        if (peerTransportRef.current === 'bc') return;
        lastErrType = err?.type || 'error';
        lastErrMessage = err?.message || '';
        console.error('[APEX-MP] Guest peer error:', {
          type: lastErrType,
          message: lastErrMessage,
          raw: err,
        });

        if (lastErrType === 'peer-unavailable') {
          sawPeerUnavailable = true;
          // Give BroadcastChannel 450ms if same-PC, else retry PeerJS up to MAX_JOIN_RETRIES
          const grace = window.setTimeout(() => {
            if (peerTransportRef.current !== 'none') return;
            scheduleRetryOrFail('Peer unavailable');
          }, 450);
          timersRef.current.push(grace);
        } else {
          sawSignalingError = true;
          const grace = window.setTimeout(() => {
            if (peerTransportRef.current !== 'none') return;
            window.clearTimeout(joinTimeout);
            finishWithDiagnosticError();
          }, 550);
          timersRef.current.push(grace);
        }
      });
    },
    [cleanupPeer, handleHostMessageOnPeer, resetNetworkRefs]
  );

  const leaveRoom = useCallback(() => {
    cleanupPeer();
    setRole('none');
    setStatus('idle');
    setCloudStatus('idle');
    setCloudNote(null);
    setRoomCode('');
    setPlayers([]);
    setError(null);
    setRaceLaunch(null);
  }, [cleanupPeer]);

  const toggleFillWithAi = useCallback(
    (nextVal: boolean) => {
      setFillWithAi(nextVal);
      fillWithAiRef.current = nextVal;
      if (roleRef.current === 'host') {
        syncHostLobbyState(
          peerPlayersRef.current,
          levelIdRef.current,
          envPresetRef.current,
          nextVal
        );
      }
    },
    [syncHostLobbyState]
  );

  const startMultiplayerRace = useCallback(() => {
    if (roleRef.current !== 'host') return;
    resetNetworkRefs();
    raceRunCounterRef.current += 1;
    const runId = raceRunCounterRef.current;
    const countdownMs = 3400;
    const hostLaunchEpochMs = Date.now() + countdownMs;
    const slotted = reassignGridSlots(peerPlayersRef.current);

    sendFromHost({
      type: 'start_race',
      runId,
      levelId: levelIdRef.current,
      envPreset: envPresetRef.current,
      fillWithAi: fillWithAiRef.current,
      players: slotted,
      countdownMs,
      hostLaunchEpochMs,
    });

    setStatus('racing');
    setRaceLaunch({
      runId,
      levelId: levelIdRef.current,
      envPreset: envPresetRef.current,
      fillWithAi: fillWithAiRef.current,
      players: slotted,
      launchLocalTimeMs: performance.now() + countdownMs,
    });
  }, [sendFromHost, resetNetworkRefs]);

  const returnToLobby = useCallback(() => {
    resetNetworkRefs();
    setRaceLaunch(null);
    if (roleRef.current === 'host') {
      setStatus('hosting');
      sendFromHost({ type: 'return_to_lobby' });
    } else if (roleRef.current === 'peer') {
      setStatus('connected');
    }
  }, [sendFromHost, resetNetworkRefs]);

  // Called inside RaceScene useFrame (~30 Hz) to send local racer state & (if host) relay world snapshot
  const publishRaceSnapshot = useCallback(
    (localState: NetworkRacerState, aiSnapshots: SyncedAiSnapshot[]) => {
      const nowPerf = performance.now();
      if (nowPerf - lastBroadcastMsRef.current < 33) return;
      lastBroadcastMsRef.current = nowPerf;

      if (roleRef.current === 'host') {
        hostRacersMapRef.current['host'] = localState;
        sendFromHost({
          type: 'world_state',
          hostSentAtMs: Date.now(),
          racers: hostRacersMapRef.current,
          aiStates: aiSnapshots,
        });
      } else if (roleRef.current === 'peer') {
        sendFromPeer({
          type: 'player_state',
          state: localState,
        });
      }
    },
    [sendFromHost, sendFromPeer]
  );

  const localPlayer = players.find((p) => p.playerId === localPlayerId);

  return {
    role,
    status,
    cloudStatus,
    cloudNote,
    roomCode,
    error,
    players,
    localPlayerId,
    localGridSlot: localPlayer?.gridSlot ?? 0,
    fillWithAi,
    roomLevelId,
    roomEnvPreset,
    raceLaunch,
    lobbyReturnSignal,
    remoteRacersRef,
    remoteLastSeenRef,
    syncedAiStatesRef,
    hostRoom,
    joinRoom,
    leaveRoom,
    toggleFillWithAi,
    startMultiplayerRace,
    returnToLobby,
    publishRaceSnapshot,
  };
}
