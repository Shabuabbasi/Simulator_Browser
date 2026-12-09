import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { PagesService } from './pages.service';
import { PreviewDto, PublishDto } from './publish.dto';

@Controller()
export class PagesController {
  constructor(private readonly pages: PagesService) {}

  @Get('sites')
  listSites() {
    return this.pages.listSites();
  }

  @Post('sites')
  @HttpCode(201)
  publish(@Body() dto: PublishDto) {
    return this.pages.publish(dto);
  }

  @Post('sites/preview')
  @HttpCode(200)
  preview(@Body() dto: PreviewDto) {
    return this.pages.preview(dto);
  }

  @Get('pages/:pageId')
  async getPage(@Param('pageId') pageId: string) {
    return this.pages.toView(await this.pages.getPage(pageId));
  }
}

