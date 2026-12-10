const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function layout({ heading, paragraphs, action }) {
  const text = [heading, "", ...paragraphs, ...(action ? ["", `${action.label}: ${action.url}`] : []), "", "— Allergy Africa"].join("\n");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#2a1a10;max-width:560px;margin:auto;padding:24px">
<h1 style="font-size:22px">${escape(heading)}</h1>
${paragraphs.map((p) => `<p>${escape(p)}</p>`).join("\n")}
${action ? `<p><a href="${escape(action.url)}" style="display:inline-block;background:#c2410c;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:600">${escape(action.label)}</a></p><p style="font-size:12px;color:#6b5a4e">Or open this link: ${escape(action.url)}</p>` : ""}
<p style="font-size:12px;color:#6b5a4e">Allergy Africa</p></body></html>`;
  return { text, html };
}

export function verifyEmailMessage({ to, name, url, hours }) {
  return {
    to,
    subject: "Confirm your email address",
    ...layout({
      heading: `Welcome, ${name}`,
      paragraphs: ["Please confirm your email address to finish setting up your Allergy Africa account.", `This link expires in ${hours} hours. If you didn't create an account, you can ignore this email.`],
      action: { label: "Confirm email", url },
    }),
  };
}

export function resetPasswordMessage({ to, name, url, minutes }) {
  return {
    to,
    subject: "Reset your password",
    ...layout({
      heading: `Hi ${name}`,
      paragraphs: ["Someone (hopefully you) asked to reset the password for your Allergy Africa account.", `This link expires in ${minutes} minutes and can be used once. If you didn't ask for this, ignore this email: your password won't change.`],
      action: { label: "Choose a new password", url },
    }),
  };
}

export function passwordChangedMessage({ to, name }) {
  return {
    to,
    subject: "Your password was changed",
    ...layout({
      heading: `Hi ${name}`,
      paragraphs: ["The password for your Allergy Africa account was just changed, and other devices were signed out.", "If this wasn't you, reset your password immediately and contact support."],
    }),
  };
}

export function changeEmailMessage({ to, name, url, hours }) {
  return {
    to,
    subject: "Confirm your new email address",
    ...layout({
      heading: `Hi ${name}`,
      paragraphs: ["Confirm this address to make it the email for your Allergy Africa account.", `This link expires in ${hours} hours.`],
      action: { label: "Confirm new email", url },
    }),
  };
}

export function emailChangeRequestedNotice({ to, name, newEmail }) {
  return {
    to,
    subject: "Email change requested",
    ...layout({
      heading: `Hi ${name}`,
      paragraphs: [`A request was made to change your Allergy Africa email to ${newEmail}. Nothing changes until the new address is confirmed.`, "If this wasn't you, change your password now."],
    }),
  };
}

export function accountDeactivatedMessage({ to, name }) {
  return {
    to,
    subject: "Your account was deactivated",
    ...layout({
      heading: `Goodbye for now, ${name}`,
      paragraphs: ["Your Allergy Africa account has been deactivated and you've been signed out everywhere.", "If you want it back, or if this wasn't you, contact support."],
    }),
  };
}

export function deleteAccountMessage({ to, name, url, minutes }) {
  return {
    to,
    subject: "Confirm permanent account deletion",
    ...layout({
      heading: `Hi ${name}`,
      paragraphs: [
        "Someone (hopefully you) requested permanent deletion of your Allergy Africa account and personal data.",
        `This link expires in ${minutes} minutes and can be used once. If you didn't ask for this, ignore this email: your account will not change.`,
      ],
      action: { label: "Confirm account deletion", url },
    }),
  };
}

export function accountInviteMessage({ to, name, url, hours, invitedBy, roleLabel }) {
  return {
    to,
    subject: "Your Allergy Africa account is ready",
    ...layout({
      heading: `Hi ${name}`,
      paragraphs: [
        `${invitedBy} created an Allergy Africa account for you${roleLabel ? ` with the role "${roleLabel}"` : ""}.`,
        `Choose a password to start using it. This link expires in ${hours} hours and can be used once. If you weren't expecting this, ignore this email and nothing will happen.`,
      ],
      action: { label: "Choose your password", url },
    }),
  };
}
