import { useParams } from 'react-router-dom';
import { FroyekChatWorkspace } from '../components/chat/FroyekChatWorkspace';

export default function ChatPage() {
  const { sessionId } = useParams<{ sessionId?: string }>();

  return (
    <div
      style={{ colorScheme: 'light' }}
      className="mx-auto flex h-[calc(100dvh-11rem)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-sm sm:h-[calc(100dvh-9.75rem)] lg:h-[calc(100dvh-5.25rem)]"
    >
      <FroyekChatWorkspace
        mode="page"
        routeSessionId={sessionId ?? null}
      />
    </div>
  );
}
