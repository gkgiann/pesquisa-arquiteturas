export interface AntiFraudResult {
  approved: boolean;
}

export interface IAntiFraudService {
  check(customerId: string, amount: number): Promise<AntiFraudResult>;
}
