import { get, set } from 'idb-keyval';
import { InterviewAnalysis } from './gemini';

export interface SessionMetadata {
  id: string;
  date: string;
  questions: string[];
  evaluations: (InterviewAnalysis | null)[];
  averageScore: number;
}

const STORAGE_KEY = 'ai-interview-coach-dir-handle';

export async function getSavedDirectory(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const handle = await get<FileSystemDirectoryHandle>(STORAGE_KEY);
    if (handle) {
      // Need to verify permission. If user previously granted it, it might still be valid,
      // but usually the browser prompts again upon page reload when requestPermission is called.
      const permission = await verifyPermission(handle, true);
      if (permission) return handle;
    }
  } catch (err) {
    console.error("Failed to get saved directory:", err);
  }
  return null;
}

export async function selectDirectory(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const handle = await (window as any).showDirectoryPicker({
      mode: 'readwrite',
    });
    await set(STORAGE_KEY, handle);
    return handle;
  } catch (err) {
    console.error("User cancelled or failed to select directory:", err);
    return null;
  }
}

async function verifyPermission(fileHandle: FileSystemHandle, withPrompt = true) {
  const opts = { mode: 'readwrite' as const };
  
  // Check if we already have permission, if so, return true.
  if ((await (fileHandle as any).queryPermission(opts)) === 'granted') {
    return true;
  }
  
  // Request permission to the file, if the user grants permission, return true.
  if (withPrompt && (await (fileHandle as any).requestPermission(opts)) === 'granted') {
    return true;
  }
  
  // The user did not grant permission, return false.
  return false;
}

export async function saveSession(
  dirHandle: FileSystemDirectoryHandle,
  questions: string[],
  evaluations: (InterviewAnalysis | null)[],
  videos: Blob[]
): Promise<SessionMetadata> {
  try {
    const date = new Date();
    // Format: Session_YYYY-MM-DD_HH-MM-SS
    const sessionId = `Session_${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}_${String(date.getHours()).padStart(2, '0')}-${String(date.getMinutes()).padStart(2, '0')}-${String(date.getSeconds()).padStart(2, '0')}`;
    
    // Create session directory
    const sessionDir = await dirHandle.getDirectoryHandle(sessionId, { create: true });
    
    // Calculate average score
    const validEvals = evaluations.filter(e => e !== null) as InterviewAnalysis[];
    const averageScore = validEvals.length > 0
      ? Math.round(validEvals.reduce((acc, curr) => acc + (curr.overallScore || 0), 0) / validEvals.length)
      : 0;

    const metadata: SessionMetadata = {
      id: sessionId,
      date: date.toISOString(),
      questions,
      evaluations,
      averageScore
    };

    // Write metadata.json
    const metaFileHandle = await sessionDir.getFileHandle('metadata.json', { create: true });
    const metaWritable = await (metaFileHandle as any).createWritable();
    await metaWritable.write(JSON.stringify(metadata, null, 2));
    await metaWritable.close();

    // Write videos
    for (let i = 0; i < videos.length; i++) {
      const videoHandle = await sessionDir.getFileHandle(`question_${i + 1}.webm`, { create: true });
      const videoWritable = await (videoHandle as any).createWritable();
      await videoWritable.write(videos[i]);
      await videoWritable.close();
    }
    
    console.log(`Session ${sessionId} saved successfully.`);
    return metadata;
  } catch (err) {
    console.error("Failed to save session:", err);
    throw err;
  }
}

export async function loadHistory(dirHandle: FileSystemDirectoryHandle): Promise<SessionMetadata[]> {
  const sessions: SessionMetadata[] = [];
  try {
    for await (const entry of (dirHandle as any).values()) {
      if (entry.kind === 'directory' && entry.name.startsWith('Session_')) {
        try {
          const sessionDir = await dirHandle.getDirectoryHandle(entry.name);
          const metaFileHandle = await sessionDir.getFileHandle('metadata.json');
          const file = await metaFileHandle.getFile();
          const text = await file.text();
          const metadata: SessionMetadata = JSON.parse(text);
          sessions.push(metadata);
        } catch (err) {
          console.warn(`Could not read metadata for ${entry.name}`, err);
        }
      }
    }
  } catch (err) {
    console.error("Failed to load history:", err);
  }
  
  // Sort by date descending
  return sessions.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export async function getVideoUrl(
  dirHandle: FileSystemDirectoryHandle,
  sessionId: string,
  questionIndex: number
): Promise<string | null> {
  try {
    const sessionDir = await dirHandle.getDirectoryHandle(sessionId);
    const videoHandle = await sessionDir.getFileHandle(`question_${questionIndex + 1}.webm`);
    const file = await videoHandle.getFile();
    return URL.createObjectURL(file);
  } catch (err) {
    console.error(`Failed to load video for ${sessionId} q${questionIndex + 1}`, err);
    return null;
  }
}

export async function deleteSession(dirHandle: FileSystemDirectoryHandle, sessionId: string): Promise<void> {
  try {
    await dirHandle.removeEntry(sessionId, { recursive: true });
    console.log(`Session ${sessionId} deleted successfully.`);
  } catch (err) {
    console.error(`Failed to delete session ${sessionId}:`, err);
    throw err;
  }
}

export async function updateSessionEvaluation(
  dirHandle: FileSystemDirectoryHandle,
  sessionId: string,
  questionIndex: number,
  evaluation: InterviewAnalysis
): Promise<SessionMetadata> {
  const sessionDir = await dirHandle.getDirectoryHandle(sessionId);
  const metaFileHandle = await sessionDir.getFileHandle('metadata.json');
  const file = await metaFileHandle.getFile();
  const text = await file.text();
  const metadata: SessionMetadata = JSON.parse(text);

  metadata.evaluations[questionIndex] = evaluation;

  const validEvals = metadata.evaluations.filter(e => e !== null) as InterviewAnalysis[];
  metadata.averageScore = validEvals.length > 0
    ? Math.round(validEvals.reduce((acc, curr) => acc + (curr.overallScore || 0), 0) / validEvals.length)
    : 0;

  const metaWritable = await (metaFileHandle as any).createWritable();
  await metaWritable.write(JSON.stringify(metadata, null, 2));
  await metaWritable.close();

  return metadata;
}
