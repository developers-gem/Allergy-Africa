import { useAuth } from "@/context/AuthContext.jsx";
import { AuthForm } from "./AuthForm.jsx";

export function RegisterPage() {
  const { register } = useAuth();
  return <AuthForm mode="register" onSubmit={register} />;
}
