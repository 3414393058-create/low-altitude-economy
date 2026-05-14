import { useEffect, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import type { Telemetry } from '../types';

export function useSocket(onTelemetry: (data: Telemetry) => void) {
  const socketRef = useRef<Socket | null>(null);
  const cbRef = useRef(onTelemetry);
  cbRef.current = onTelemetry;

  useEffect(() => {
    const socket = io('/', { transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('telemetry', (data: Telemetry) => {
      cbRef.current(data);
    });

    socket.on('simulation:stopped', (data: any) => {
      console.log('Simulation stopped:', data);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  return socketRef;
}
