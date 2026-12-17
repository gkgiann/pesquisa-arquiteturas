import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { EmailService } from './email.service';
import { OrderController } from './order.controller';
import { OrderService } from './order.service';
import { PrismaService } from './prisma.service';

@Module({
  imports: [HttpModule.register({})],
  controllers: [OrderController],
  providers: [OrderService, PrismaService, EmailService],
})
export class OrderModule {}
