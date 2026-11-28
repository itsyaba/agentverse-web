import type { Metadata } from 'next';
import { MissionConsole } from './mission-console';

export const metadata: Metadata = { title: 'Offline preview · AgentVerse' };

/** Built-in fixture events only. Nothing here touches the API, a wallet or a provider. */
export default function DemoPage() {
  return <MissionConsole />;
}
