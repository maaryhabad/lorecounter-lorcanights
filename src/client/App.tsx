import { lazy, Suspense, useEffect } from "react";
import { GameBoard } from "./components/GameBoard.tsx";
import { SetupScreen } from "./components/SetupScreen.tsx";
import { useAuthStore } from "./store/authStore.ts";
import { useMatchStore } from "./store/matchStore.ts";

const GroupsModal = lazy(() =>
  import("./components/GroupsModal.tsx").then((m) => ({ default: m.GroupsModal })),
);
const AuthModal = lazy(() =>
  import("./components/AuthModal.tsx").then((m) => ({ default: m.AuthModal })),
);
const ContactsModal = lazy(() =>
  import("./components/ContactsModal.tsx").then((m) => ({ default: m.ContactsModal })),
);
const SettingsModal = lazy(() =>
  import("./components/SettingsModal.tsx").then((m) => ({ default: m.SettingsModal })),
);

export function App() {
  const match = useMatchStore((s) => s.match);
  const groupsModalOpen = useMatchStore((s) => s.groupsModalOpen);
  const hydrate = useMatchStore((s) => s.hydrate);
  const authModalOpen = useAuthStore((s) => s.authModalOpen);
  const contactsModalOpen = useAuthStore((s) => s.contactsModalOpen);
  const settingsModalOpen = useAuthStore((s) => s.settingsModalOpen);
  const fetchMe = useAuthStore((s) => s.fetchMe);

  useEffect(() => {
    void hydrate();
    void fetchMe();
  }, [hydrate, fetchMe]);

  return (
    <>
      {match ? <GameBoard /> : <SetupScreen />}
      {groupsModalOpen && (
        <Suspense fallback={null}>
          <GroupsModal />
        </Suspense>
      )}
      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal />
        </Suspense>
      )}
      {contactsModalOpen && (
        <Suspense fallback={null}>
          <ContactsModal />
        </Suspense>
      )}
      {settingsModalOpen && (
        <Suspense fallback={null}>
          <SettingsModal />
        </Suspense>
      )}
    </>
  );
}
