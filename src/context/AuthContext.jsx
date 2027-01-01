import { createContext, useContext, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { supabase } from "../services/supabase";

export const AuthContext = createContext();

async function loadProfile(session) {
  if (!session) return null;
  const { data, error } = await supabase.from("profiles").select("*").eq("id", session.user.id).single();
  if (error) throw error;
  return data;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => loadProfile(data.session))
      .then(setUser)
      .catch(console.error)
      .finally(() => setLoading(false));

    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") setUser(null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const login = async (credentials) => {
    try {
      const { data, error } = await supabase.auth.signInWithPassword(credentials);
      if (error) throw error;
      const profile = await loadProfile(data.session);
      setUser(profile);
      toast.success(`Welcome back, ${profile.name || "User"}!`);
      navigate(profile.role === "admin" ? "/admin/dashboard" : "/member-dashboard");
    } catch (err) {
      toast.error(err.message);
      throw err;
    }
  };

  const logout = async () => {
    await supabase.auth.signOut();
    navigate("/login");
  };

  const role = user?.role ?? null;

  return (
    <AuthContext.Provider
      value={{ user, role, isAuthenticated: !!user, isAdmin: role === "admin", isMember: role === "member", login, logout, loading }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
