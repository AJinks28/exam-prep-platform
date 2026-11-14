import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Log in" };

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

// Messages for the ways a visitor can arrive here. Fixed strings only: nothing
// from the URL is ever printed.
function noticeFor(params: Record<string, string | string[] | undefined>) {
  if (first(params.verified)) {
    return { destructive: false, text: "Email verified. You can log in now." };
  }
  if (first(params.reset)) {
    return {
      destructive: false,
      text: "Password updated. Log in with your new password.",
    };
  }
  const error = first(params.error);
  if (error === "link-expired") {
    return {
      destructive: true,
      text: "That link has expired or was already used. Request a new one.",
    };
  }
  if (error === "invalid-link") {
    return { destructive: true, text: "That link is not valid." };
  }
  if (first(params.reason) === "other-device") {
    return {
      destructive: true,
      text: "You were signed out because your account was used on another device.",
    };
  }
  return null;
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const notice = noticeFor(params);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1>Log in</h1>
        </CardTitle>
        <CardDescription>
          Welcome back. Log in to continue your preparation.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {notice ? (
          <Alert variant={notice.destructive ? "destructive" : "default"}>
            <AlertDescription>{notice.text}</AlertDescription>
          </Alert>
        ) : null}
        <LoginForm next={first(params.next)} />
      </CardContent>
    </Card>
  );
}
