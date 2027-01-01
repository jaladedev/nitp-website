import { useState } from "react";
import { supabase } from "../../services/supabase";

export default function RegisterPage() {
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const { data, error } = await supabase.auth.signUp({
        email: form.email,
        password: form.password,
        options: {
          data: { name: form.name.trim() },
          emailRedirectTo: `${window.location.origin}/login`,
        },
      });
      if (error) throw error;
      // A session means email confirmation is off: reload so the profile is picked up.
      if (data.session) window.location.assign("/member-dashboard");
      else setSent(true);
    } catch (err) {
      setError(err.message || "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  const input = "w-full border p-2 rounded";

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-50">
      <div className="bg-white shadow p-6 rounded w-full max-w-sm">
        <h1 className="text-2xl font-bold mb-4">Create an Account</h1>

        {error && <p className="text-red-600 mb-2">{error}</p>}

        {sent ? (
          <p className="text-gray-700">Check your email for a link to confirm your account.</p>
        ) : (
          <form className="space-y-4" onSubmit={handleSubmit}>
            <input name="name" type="text" placeholder="Full Name" autoComplete="name" required
              value={form.name} onChange={handleChange} className={input} />
            <input name="email" type="email" placeholder="Email" autoComplete="email" required
              value={form.email} onChange={handleChange} className={input} />
            <input name="password" type="password" placeholder="Password" autoComplete="new-password" required minLength={8}
              value={form.password} onChange={handleChange} className={input} />
            <button disabled={loading} className="w-full bg-green-600 text-white py-2 rounded disabled:opacity-60">
              {loading ? "Registering..." : "Register"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
