import { Prisma, type User, type UserRole } from "@prisma/client";

import { ensureJwtSecretConfigured, signAuthToken } from "../lib/jwt.js";
import { prisma } from "../lib/prisma.js";
import { hashPassword, verifyPassword } from "../lib/passwords.js";

/** User shape returned by the API — never includes the password hash. */
export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  favouriteGenres: string[];
  isSynthetic: boolean;
  createdAt: Date;
}

export interface AuthResult {
  user: PublicUser;
  token: string;
}

export class EmailAlreadyRegisteredError extends Error {
  public constructor() {
    super("Email already registered");
    this.name = "EmailAlreadyRegisteredError";
  }
}

export class InvalidCredentialsError extends Error {
  public constructor() {
    super("Invalid email or password");
    this.name = "InvalidCredentialsError";
  }
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    favouriteGenres: [...user.favouriteGenres],
    isSynthetic: user.isSynthetic,
    createdAt: user.createdAt,
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

export async function registerUser(input: {
  email: string;
  name: string;
  password: string;
}): Promise<AuthResult> {
  // Fail before creating anything if tokens cannot be signed.
  ensureJwtSecretConfigured();
  const passwordHash: string = await hashPassword(input.password);

  let user: User;
  try {
    user = await prisma.user.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash,
        // Role is deliberately never taken from client input;
        // new registrations are always USER. Promote to ADMIN
        // directly in the database.
      },
    });
  } catch (error: unknown) {
    if (isUniqueConstraintError(error)) {
      throw new EmailAlreadyRegisteredError();
    }
    throw error;
  }

  return { user: toPublicUser(user), token: signAuthToken(user) };
}

/**
 * A real bcrypt hash of a throwaway password, compared against when
 * the email is unknown so login latency does not reveal whether an
 * account exists.
 */
const DUMMY_PASSWORD_HASH =
  "$2b$10$CMwpw2RjNyFyKeKhXzRdEeRAHZvk19UUqTdirjnJa65031W2fgofS";

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<AuthResult> {
  ensureJwtSecretConfigured();

  const user: User | null = await prisma.user.findUnique({
    where: { email: input.email },
  });

  // Same error (and roughly the same bcrypt latency) for unknown
  // email and wrong password so the API does not reveal which
  // emails are registered.
  const passwordMatches: boolean = await verifyPassword(
    input.password,
    user?.passwordHash ?? DUMMY_PASSWORD_HASH,
  );
  if (user === null || !passwordMatches) {
    throw new InvalidCredentialsError();
  }

  return { user: toPublicUser(user), token: signAuthToken(user) };
}

export async function getUserById(
  userId: string,
): Promise<PublicUser | null> {
  const user: User | null = await prisma.user.findUnique({
    where: { id: userId },
  });
  return user === null ? null : toPublicUser(user);
}

export async function updateFavouriteGenres(
  userId: string,
  genres: readonly string[],
): Promise<PublicUser> {
  const favouriteGenres: string[] = [...new Set(genres)];

  const user: User = await prisma.user.update({
    where: { id: userId },
    data: { favouriteGenres },
  });
  return toPublicUser(user);
}
