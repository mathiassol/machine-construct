import { Gamepad2, HardDrive, Monitor, Server, Wrench, Workflow } from "lucide-react";
import type { BuildKind } from "@/domain/types";

const ICONS = { gaming: Gamepad2, workstation: Workflow, server: Server, nas: HardDrive, office: Monitor, custom: Wrench };

export function KindIcon({ kind, className }: { kind: BuildKind; className?: string }) {
  const I = ICONS[kind] ?? Wrench;
  return <I className={className} />;
}
