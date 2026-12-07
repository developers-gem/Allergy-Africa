import { useAuth } from "@/context/AuthContext.jsx";
import { AuthForm } from "./AuthForm.jsx";

export function LoginPage() {
  const { login } = useAuth();
  return <AuthForm mode="login" onSubmit={login} />;
}
