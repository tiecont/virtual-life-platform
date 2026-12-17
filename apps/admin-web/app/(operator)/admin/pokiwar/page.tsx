import Studio from './studio';
export const dynamic = 'force-dynamic';
export default function Page() {
  return (
    <Studio
      game={
        process.env.POKIWAR_GAME_ORIGIN ||
        (process.env.NODE_ENV === 'development' ? 'http://127.0.0.1:5178' : '')
      }
    />
  );
}
