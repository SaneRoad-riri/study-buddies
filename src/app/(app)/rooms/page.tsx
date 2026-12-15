"use client";

import { RoomsHub } from "@/components/Rooms";
import { PageHeader } from "@/components/ui";

export default function RoomsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Rooms" subtitle="Switch rooms, join your friends, or make a room of your own." />
      <RoomsHub />
    </div>
  );
}
