import { pets, users, type Pet, type User } from "./schema";

// What other people may see. Storage selects these columns instead of whole
// rows, so a password hash, email, phone number, location or medical note never
// leaves the database for somebody else's screen. Add a column here only if it
// is meant to be visible to every logged-in user.
export const publicUserColumns = {
  id: users.id,
  firstName: users.firstName,
  lastName: users.lastName,
  avatar: users.avatar,
  role: users.role,
  verified: users.verified,
};

export const publicPetColumns = {
  id: pets.id,
  name: pets.name,
  breed: pets.breed,
  species: pets.species,
  avatar: pets.avatar,
};

export type PublicUser = Pick<User, keyof typeof publicUserColumns>;
export type PublicPet = Pick<Pet, keyof typeof publicPetColumns>;

/** The account holder's own record: everything except the password hash. */
export type OwnUser = Omit<User, "password">;

export function toPublicUser(user: PublicUser): PublicUser {
  const { id, firstName, lastName, avatar, role, verified } = user;
  return { id, firstName, lastName, avatar, role, verified };
}

export function toOwnUser(user: User): OwnUser {
  const { password: _password, ...own } = user;
  return own;
}
