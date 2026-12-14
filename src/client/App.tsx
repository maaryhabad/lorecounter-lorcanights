import { useEffect } from "react";
import { GameBoard } from "./components/GameBoard.tsx";
import { GroupsModal } from "./components/GroupsModal.tsx";
import { SetupScreen } from "./components/SetupScreen.tsx";
import { useMatchStore } from "./store/matchStore.ts";

export function App() {
  const match = useMatchStore((s) => s.match);
  const hydrate = useMatchStore((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <>
      {match ? <GameBoard /> : <SetupScreen />}
      <GroupsModal />
    </>
  );
}
