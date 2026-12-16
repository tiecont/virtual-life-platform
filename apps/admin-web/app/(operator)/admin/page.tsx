import './dashboard.css';
import OperatorConsole from '../../../features/operations/modules/console/presentation/operator-console';
import StudioOverview from './studio-overview';

export default function Page() {
  const game =
    process.env.POKIWAR_GAME_ORIGIN ||
    (process.env.NODE_ENV === 'development' ? 'http://127.0.0.1:5179' : '');
  return (
    <OperatorConsole>
      <StudioOverview game={game} />
    </OperatorConsole>
  );
}
