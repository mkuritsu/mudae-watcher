import { z } from "zod";

export const Registration = z.compile(
  z.object({
    guildId: z.string(),
    registeredAt: z.iso.datetime(),
  }),
);
export type Registration = z.infer<typeof Registration>;

export const ListRegistrationsResponse = z.compile(
  z.object({ registrations: z.array(Registration) }),
);
export type ListRegistrationsResponse = z.infer<typeof ListRegistrationsResponse>;

export const AddRegistrationRequest = z.compile(z.object({ guildId: z.string() }));
export type AddRegistrationRequest = z.infer<typeof AddRegistrationRequest>;

export const AddRegistrationResponse = z.compile(
  z.object({ registration: Registration, created: z.boolean() }),
);
export type AddRegistrationResponse = z.infer<typeof AddRegistrationResponse>;

export const RemoveRegistrationParams = z.compile(z.object({ guildId: z.string() }));
export type RemoveRegistrationParams = z.infer<typeof RemoveRegistrationParams>;

export const RemoveRegistrationResponse = z.compile(z.object({ removed: z.boolean() }));
export type RemoveRegistrationResponse = z.infer<typeof RemoveRegistrationResponse>;
