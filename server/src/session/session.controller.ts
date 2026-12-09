import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { SessionService } from './session.service';
import { MoveDto, NavigateDto, ScrollDto, SearchDto } from './session.dto';

@Controller('people/:personId')
export class SessionController {
  constructor(private readonly session: SessionService) {}

  @Get('session')
  get(@Param('personId') personId: string) {
    return this.session.getSession(personId);
  }

  @Post('navigate')
  @HttpCode(200)
  navigate(@Param('personId') personId: string, @Body() dto: NavigateDto) {
    return this.session.navigate(personId, dto.address, dto.via, dto.rev);
  }

  @Post('search')
  @HttpCode(200)
  search(@Param('personId') personId: string, @Body() dto: SearchDto) {
    return this.session.runSearch(personId, dto.q, dto.rev);
  }

  @Post('back')
  @HttpCode(200)
  back(@Param('personId') personId: string, @Body() dto: MoveDto) {
    return this.session.back(personId, dto.rev);
  }

  @Post('forward')
  @HttpCode(200)
  forward(@Param('personId') personId: string, @Body() dto: MoveDto) {
    return this.session.forward(personId, dto.rev);
  }

  @Patch('session/scroll')
  @HttpCode(200)
  scroll(@Param('personId') personId: string, @Body() dto: ScrollDto) {
    return this.session.saveScroll(personId, dto.entryId, dto.y);
  }
}
