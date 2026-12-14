import { Body, Controller, Delete, Get, Header, Param, Post, UseGuards } from '@nestjs/common';
import type { CenterPrincipal } from '../access/access.service';
import { CurrentCenterPrincipal } from '../access/decorators/access.decorators';
import { CenterAuthGuard } from '../access/guards/access.guard';
import { ExpensesService } from './expenses.service';

@Controller('v1/center-admin/expenses')
@UseGuards(CenterAuthGuard)
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.expenses.list(principal);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  create(@Body() body: unknown, @CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.expenses.create(body, principal);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.expenses.remove(id, principal);
  }
}
