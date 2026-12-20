import { lazy, Suspense, useEffect } from "react";
import { GameBoard } from "./components/GameBoard.tsx";
import { SetupScreen } from "./components/SetupScreen.tsx";
import { useMatchStore } from "./store/matchStore.ts";

const GroupsModal = lazy(() =>
  import("./components/GroupsModal.tsx").then((m) => ({ default: m.GroupsModal })),
);

export function App() {
  const match = useMatchStore((s) => s.match);
  const groupsModalOpen = useMatchStore((s) => s.groupsModalOpen);
  const hydrate = useMatchStore((s) => s.hydrate);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  return (
    <>
      {match ? <GameBoard /> : <SetupScreen />}
      {groupsModalOpen && (
        <Suspense fallback={null}>
          <GroupsModal />
        </Suspense>
      )}
    </>
  );
}
