import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import {
  AntiFraudResult,
  IAntiFraudService,
} from '../../domain/ports/antifraud.service';

const ANTIFRAUD_URL = 'https://api.antifraud.com/check';

@Injectable()
export class AntiFraudAdapter implements IAntiFraudService {
  constructor(private readonly httpService: HttpService) {}

  async check(
    customerId: string,
    amount: number,
  ): Promise<AntiFraudResult> {
    const response = await firstValueFrom(
      this.httpService.post<AntiFraudResult>(ANTIFRAUD_URL, {
        customerId,
        amount,
      }),
    );
    return response.data;
  }
}
