import { Module } from '@nestjs/common';
import { SearchService } from './search.service';
import { PagesModule } from '../pages/pages.module';

@Module({
  imports: [PagesModule],
  providers: [SearchService],
  exports: [SearchService],
})
export class SearchModule {}
