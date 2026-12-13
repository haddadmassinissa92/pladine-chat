"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import ChatContainer from "@/components/ChatContainer";
import { useAuthStore } from "@/store/useAuthStore";
import { useChatStore } from "@/store/useChatStore";

export default function Home() {
  const router = useRouter();
  const { checkAuth, isCheckingAuth, authUser } = useAuthStore();
  const { selectedUser, selectedGroup } = useChatStore();

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    if (!isCheckingAuth && !authUser) {
      router.replace("/login");
    }
  }, [isCheckingAuth, authUser, router]);

  if (isCheckingAuth || !authUser) {
    return (
      <div className="flex h-screen items-center justify-center">
        Chargement...
      </div>
    );
  }

  const hasSelection = selectedUser || selectedGroup;

  return (
    <div className="relative h-screen h-dvh overflow-hidden sm:flex">
      <div
        className={`absolute inset-0 min-w-0 overflow-hidden sm:relative sm:w-72 sm:min-w-0 sm:flex-none transition-transform duration-300 ease-in-out ${
          hasSelection ? "-translate-x-full sm:translate-x-0" : "translate-x-0"
        }`}
      >
        <Sidebar />
      </div>

      <div
        className={`absolute inset-0 min-w-0 overflow-hidden sm:relative sm:min-w-0 sm:flex-1 transition-transform duration-300 ease-in-out ${
          hasSelection ? "translate-x-0" : "translate-x-full sm:translate-x-0"
        }`}
      >
        <ChatContainer />
      </div>
    </div>
  );
}
