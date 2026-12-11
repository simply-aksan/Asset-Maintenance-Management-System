"use client";

import React from "react";
import { useAuth } from "@/context/auth-context";
import { useToast } from "@/context/toast-context";
import { api, ApiError } from "@/lib/api";
import { invalidateCache, mutateCache, useCachedQuery } from "@/lib/store";
import type { Role, User } from "@/types/cmms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PillSelect, type PillOption } from "@/components/ui/pill-select";

const roleOptions: PillOption<Role>[] = [
  { value: "admin", label: "ADMIN" },
  { value: "manager", label: "MANAGER" },
  { value: "technician", label: "TECHNICIAN" },
  { value: "operator", label: "OPERATOR" },
];

export default function TeamPage() {
  const { user: currentUser } = useAuth();
  const { toast } = useToast();

  const { data: users, isLoading } = useCachedQuery("users:list", () =>
    api.listUsers()
  );

  // Instant 0ms optimistic role change with rollback
  const handleRoleChange = async (target: User, role: Role) => {
    const rollback = mutateCache<User[]>("users:list", (prev) =>
      prev.map((u) => (u.id === target.id ? { ...u, role } : u))
    );
    try {
      await api.updateUserRole(target.id, role);
      invalidateCache(["users:"]);
      toast({
        tone: "success",
        title: `Role updated`,
        description: `${target.full_name} → ${role.toUpperCase()}`,
      });
    } catch (err) {
      rollback();
      toast({
        tone: "error",
        title: "Failed to update role",
        description: err instanceof ApiError ? err.message : undefined,
      });
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-[0.04em] uppercase text-white">
          TEAM &amp; RBAC
        </h1>
        <p className="mt-1 text-sm text-neutral-500">
          Kelola personel operasional dan hak akses sistem (Admin dapat mengubah role secara instan).
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Registered Personnel</CardTitle>
          <CardDescription>Total akun terdaftar: {users?.length ?? 0}</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading && !users ? (
            <p className="text-sm text-neutral-500">Loading personnel list...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/[0.06] text-[11px] uppercase tracking-wider text-neutral-500">
                    <th className="py-3 pr-4">Name</th>
                    <th className="py-3 pr-4">Email</th>
                    <th className="py-3 pr-4">Department</th>
                    <th className="py-3 pr-4">Role</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {(users || []).map((u) => (
                    <tr key={u.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 pr-4 font-medium text-white">
                        {u.full_name}
                      </td>
                      <td className="py-3.5 pr-4 font-mono text-xs text-neutral-400">
                        {u.email}
                      </td>
                      <td className="py-3.5 pr-4 text-neutral-300">
                        {u.department || "—"}
                      </td>
                      <td className="py-3.5 pr-4">
                        {currentUser?.role === "admin" && u.id !== currentUser.id ? (
                          <PillSelect
                            value={u.role}
                            options={roleOptions}
                            onChange={(nextRole) => void handleRoleChange(u, nextRole)}
                            className="w-36"
                          />
                        ) : (
                          <Badge variant="warning" className="uppercase">
                            {u.role}
                          </Badge>
                        )}
                      </td>
                      <td className="py-3.5">
                        <Badge variant={u.is_active ? "success" : "danger"}>
                          {u.is_active ? "Active" : "Disabled"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
