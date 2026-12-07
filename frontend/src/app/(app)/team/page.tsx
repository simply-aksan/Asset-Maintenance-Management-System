"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/auth-context";
import { api, ApiError } from "@/lib/api";
import type { Role, User } from "@/types/cmms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const roles: Role[] = ["admin", "manager", "technician", "operator"];

export default function TeamPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listUsers();
      setUsers(list);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to fetch users");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  const handleRoleChange = async (targetId: string, role: Role) => {
    setUpdatingId(targetId);
    setError(null);
    try {
      const updated = await api.updateUserRole(targetId, role);
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update role");
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight uppercase text-white">
          TEAM &amp; RBAC
        </h1>
        <p className="mt-1 text-sm text-neutral-400">
          Kelola personel operasional dan hak akses sistem (Admin dapat mengubah role).
        </p>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
          {error}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Registered Personnel</CardTitle>
          <CardDescription>Total akun terdaftar: {users.length}</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-neutral-400">Loading personnel list...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-white/8 text-[11px] uppercase tracking-wider text-neutral-500">
                    <th className="py-3 pr-4">Name</th>
                    <th className="py-3 pr-4">Email</th>
                    <th className="py-3 pr-4">Department</th>
                    <th className="py-3 pr-4">Role</th>
                    <th className="py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {users.map((u) => (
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
                          <select
                            value={u.role}
                            disabled={updatingId === u.id}
                            onChange={(e) =>
                              void handleRoleChange(u.id, e.target.value as Role)
                            }
                            className="rounded-full border border-white/15 bg-[#0E0E11] px-3 py-1 text-xs font-medium uppercase text-white focus:border-[#FFA23A] focus:outline-none"
                          >
                            {roles.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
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
