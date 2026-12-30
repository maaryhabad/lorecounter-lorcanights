import { lazy, Suspense, useEffect } from "react";
import { parseContactQrInput } from "../domain/contactQr.ts";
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
const MyDecksModal = lazy(() =>
  import("./components/MyDecksModal.tsx").then((m) => ({ default: m.MyDecksModal })),
);

export function App() {
  const match = useMatchStore((s) => s.match);
  const groupsModalOpen = useMatchStore((s) => s.groupsModalOpen);
  const hydrate = useMatchStore((s) => s.hydrate);
  const authModalOpen = useAuthStore((s) => s.authModalOpen);
  const contactsModalOpen = useAuthStore((s) => s.contactsModalOpen);
  const settingsModalOpen = useAuthStore((s) => s.settingsModalOpen);
  const myDecksModalOpen = useAuthStore((s) => s.myDecksModalOpen);
  const fetchMe = useAuthStore((s) => s.fetchMe);
  const setPendingQrContact = useAuthStore((s) => s.setPendingQrContact);
  const setContactsModalOpen = useAuthStore((s) => s.setContactsModalOpen);

  useEffect(() => {
    void hydrate();
    void fetchMe();
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      const addContactParam = url.searchParams.get("addContact");
      if (addContactParam) {
        const parsed = parseContactQrInput(addContactParam);
        if (parsed) {
          setPendingQrContact(parsed);
          setContactsModalOpen(true);
        }
        url.searchParams.delete("addContact");
        window.history.replaceState({}, "", url.toString());
      }
    }
  }, [hydrate, fetchMe, setPendingQrContact, setContactsModalOpen]);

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
      {myDecksModalOpen && (
        <Suspense fallback={null}>
          <MyDecksModal />
        </Suspense>
      )}
    </>
  );
}
