"use client";
import { useParams } from "next/navigation";
import Loja from "@/app/_components/loja";

// Cliente na mesa (QR code): pede e paga no caixa
export default function Mesa() {
  const { token } = useParams<{ token: string }>();
  return <Loja modo="mesa" token={token} />;
}
