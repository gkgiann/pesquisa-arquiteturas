import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import {
  IShippingService,
  ShippingItem,
  ShippingQuote,
} from '../../domain/ports/shipping.service';

const SHIPPING_URL = 'https://api.shipping.com/quote';

@Injectable()
export class ShippingAdapter implements IShippingService {
  constructor(private readonly httpService: HttpService) {}

  async quote(
    zipCode: string,
    items: ShippingItem[],
  ): Promise<ShippingQuote> {
    const response = await firstValueFrom(
      this.httpService.post<ShippingQuote>(SHIPPING_URL, {
        zipCode,
        items,
      }),
    );
    return response.data;
  }
}
