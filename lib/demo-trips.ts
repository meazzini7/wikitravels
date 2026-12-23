// Viaggi di esempio creati al lancio del portale da app/api/admin/seed-demo-trips
// (autori fittizi): il loro id inizia sempre così.
export function isDemoTrip(tripId: string): boolean {
  return tripId.startsWith("demo-");
}
