export class CustomerNotFoundException extends Error {
  constructor() {
    super('Customer not found');
    this.name = 'CustomerNotFoundException';
  }
}

export class CustomerInactiveException extends Error {
  constructor() {
    super('Customer is inactive');
    this.name = 'CustomerInactiveException';
  }
}
