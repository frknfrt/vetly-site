# Backend change request for optional veterinary chamber registration number

## Current dependency

MyVet `3459a54e0597e3d06f1b378cbf6aab57b358a7a0` requires `chamberRegistrationNo` in `platformadmin/api/dto/StartTrialSignupRequest.java`. The signup use case trims it and the trial record entity and Flyway V103 declare a nonnull `chamber_registration_no`. Signup retries compare the stored value. Tenant provisioning forwards it to the staff license number field.

## Proposed coordinated change

- Accept omitted, null and blank input as absent. Normalize supplied values and retain the existing length limit. Persist absence as null with a new forward migration. Preserve previously collected values.
- Update start validation, retry comparison, staff provisioning and any reporting or response DTOs that assume the field is present. Test both absent and supplied values and retries with the same submission ID. Keep OTP, legal evidence, retention and duplicate prevention unchanged.
- Agree on the public API behavior with the product owner. Deploy and verify the compatible backend under the closed signup gate first. In a separate storefront release, make the field optional and omit it if the customer leaves it blank.
- If either side rolls back, close signup first and restore a compatible pair. Include cases for a pending OTP, supplied and absent values, historical records, and no substitution of user data.

Status: superseded by VET-20. The storefront omits empty values only for a backend that declares the admin approval flow. Older backends stay unavailable to this storefront build.
