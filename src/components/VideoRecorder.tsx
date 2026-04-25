import React, { useRef, useState, useEffect, useImperativeHandle, forwardRef } from 'react';
import { Camera, Mic, AlertCircle } from 'lucide-react';
import { cn } from '@/src/lib/utils';

interface VideoRecorderProps {
  onRecordingComplete: (blob: Blob) => void;
  isRecording: boolean;
  setIsRecording: (recording: boolean) => void;
}

export interface VideoRecorderHandle {
  start: () => void;
  stop: () => void;
}

const VideoRecorder = forwardRef<VideoRecorderHandle, VideoRecorderProps>(
  ({ onRecordingComplete, isRecording, setIsRecording }, ref) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const [stream, setStream] = useState<MediaStream | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
      let isMounted = true;
      let activeStream: MediaStream | null = null;
      async function setupStream() {
        try {
          const userStream = await navigator.mediaDevices.getUserMedia({
            video: { width: 1280, height: 720, facingMode: 'user' },
            audio: true
          });
          
          if (!isMounted) {
            userStream.getTracks().forEach(track => track.stop());
            return;
          }
          
          activeStream = userStream;
          setStream(userStream);
          if (videoRef.current) {
            videoRef.current.srcObject = userStream;
          }
        } catch (err) {
          if (isMounted) {
            setError("Camera and microphone access is required to proceed.");
            console.error(err);
          }
        }
      }
      setupStream();

      return () => {
        isMounted = false;
        if (activeStream) {
          activeStream.getTracks().forEach(track => track.stop());
        }
      };
    }, []);

    useImperativeHandle(ref, () => ({
      start: () => {
        if (!stream) return;
        chunksRef.current = [];
        const mediaRecorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
        mediaRecorderRef.current = mediaRecorder;
        mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };
        mediaRecorder.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: 'video/webm' });
          onRecordingComplete(blob);
        };
        mediaRecorder.start();
        setIsRecording(true);
      },
      stop: () => {
        if (mediaRecorderRef.current && isRecording) {
          mediaRecorderRef.current.stop();
          setIsRecording(false);
        }
      }
    }));

    if (error) {
      return (
        <div className="flex flex-col items-center justify-center p-8 bg-red-50 border border-red-200 rounded-xl text-red-700">
          <AlertCircle className="w-12 h-12 mb-4" />
          <p className="text-center font-medium">{error}</p>
        </div>
      );
    }

    return (
      <div className="relative w-full aspect-video bg-neutral-900 rounded-3xl overflow-hidden shadow-2xl border-4 border-white">
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className="w-full h-full object-cover"
        />
        
        {isRecording && (
          <div className="absolute top-6 right-6 flex items-center gap-2 px-3 py-1 bg-red-600 text-white rounded-full text-[10px] font-bold animate-pulse z-20">
            <span className="w-1.5 h-1.5 bg-white rounded-full" />
            LIVE RECORDING
          </div>
        )}

        <div className="absolute top-6 left-6 flex gap-2 z-20">
          <div className="bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/20 flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-white"></div>
            <span className="text-white text-[10px] font-bold">MIC: ACTIVE</span>
          </div>
          <div className="bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/20 flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-green-400"></div>
            <span className="text-white text-[10px] font-bold">1080P HD</span>
          </div>
        </div>

        <div className="absolute inset-0 video-overlay pointer-events-none" />
      </div>
    );
  }
);

export default VideoRecorder;
